import { PATH_PAGE_SIZE, ROOT_NAMESPACE_ID, type PathBinding, type PathNamespace } from '@rezics/operations/paths';
import type { PathCommand } from '../../paths/server';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';

export const pathOwner = '01a1a000-0000-7000-8000-000000000101';
export const studioNamespace = '019b37c0-182e-7000-8000-000000000401';
export const pathZone = '019b37c0-182e-7000-8000-000000000490';
export const pathPage = 'ead3d670-1505-44ee-8048-6a35dbc97c0d';
const zones = [pathZone, '019b37c0-182e-7000-8000-000000000491'].map((id, index) => ({
  id,
  revision: '3',
  labels: { en: 'Aurora Shelf' },
  primaryLanguage: 'en',
  ownerId: pathOwner,
  visibility: 'private',
  appearance: {},
  navigation: [{ route: '' }, { route: index ? 'notes' : 'editions' }],
  deletedAt: null,
  restoreUntil: null,
}));
const blankNamespace = '019b37c0-182e-7000-8000-000000000402';
const target = { family: 'plugin' as const, id: 'aurora.components' };
const ok = (body: unknown) => ({
  status: 200,
  __responseBody: body,
  headers: { 'cache-control': 'private, no-store' },
});
const conflict = { status: 409, code: 'conflict' };
const missing = { status: 404, code: 'not_found' };

function fixture() {
  const studio: PathNamespace = {
    ownerId: storyAccountId(),
    id: studioNamespace,
    title: 'Aurora Studio',
    role: 'owner',
    policy: 'npm',
    visibility: 'public',
    version: 1,
    grants: [
      { accountId: '019b37c0-182e-7000-8000-000000000405', role: 'reader' },
      { accountId: '019b37c0-182e-7000-8000-000000000406', role: 'editor' },
    ],
  };
  const namespaces: PathNamespace[] = [
    studio,
    { ...studio, id: blankNamespace, title: 'Aurora Studio', policy: 'exact', visibility: 'private', grants: [] },
  ];
  const entrance = {
    namespaceId: ROOT_NAMESPACE_ID,
    path: 'npm',
    target: { family: 'namespace' as const, id: studio.id, title: studio.title },
    primary: true,
    revision: 1,
  };
  const first = { namespaceId: studio.id, path: 'aurora/ui', target, primary: true, revision: 1 };
  const bindings: PathBinding[] = [
    entrance,
    { ...entrance, path: 'aurora', primary: false },
    first,
    { ...first, path: 'aurora/ui-legacy', primary: false },
    ...Array.from({ length: PATH_PAGE_SIZE }, (_, i) => ({
      ...first,
      path: 'themes/' + String(i + 1).padStart(2, '0') + '-high-contrast',
      target: { ...target, id: 'aurora.theme.' + (i + 1) },
    })),
  ];
  return { namespaces, bindings };
}

let active: ReturnType<typeof fixture> | undefined;

export function preparePaths() {
  const visit = fixture();
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

const accounts = [
  {
    id: '019b37c0-182e-7000-8000-000000000405',
    kind: 'actor',
    displayName: 'Ari Chen',
    handle: 'ari',
    state: 'active',
  },
  {
    id: '019b37c0-182e-7000-8000-000000000407',
    kind: 'organization',
    displayName: 'Aurora Editors',
    handle: 'aurora',
    state: 'active',
  },
  {
    id: '019b37c0-182e-7000-8000-000000000408',
    kind: 'actor',
    displayName: 'Ari Chen',
    handle: 'ari-archive',
    state: 'active',
  },
];

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/zones',
    story: ({ request }) => (active && request.headers.has('authorization') ? ok({ zones, next: null }) : undefined),
  },
  {
    method: 'GET',
    path: /^\/v1\/zones\/([^/]+)(\/configuration)?$/,
    story: ({ request, match }) => {
      const zone = zones.find((row) => row.id === match?.[1]);
      if (!active || !zone || !request.headers.has('authorization')) return;
      if (!match?.[2]) return ok({ zone });
      return ok({
        zone,
        configuration: {
          labels: zone.labels,
          primaryLanguage: zone.primaryLanguage,
          scope: [],
          pages: zone.navigation.map(({ route }, index) => ({
            id: index ? pathPage : '6799ddbb-bc49-4343-9ffc-8850969294da',
            route,
            document: { root: { props: {} }, content: [] },
          })),
        },
        mounts: [],
      });
    },
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if (!active) return;
      const query = new URL(request.url).searchParams;
      const ids = query.get('ids')?.split(',');
      const handle = query.get('handle');
      if (!ids && !handle) return;
      return ok({
        accounts: accounts.filter((item) => (ids ? ids.includes(item.id) : item.handle === handle)),
        next: null,
      });
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/paths\/(resolve|namespace|namespaces|bindings)$/,
    story: ({ request, match }) => {
      if (!active) return;
      const { namespaces, bindings } = active;
      const query = new URL(request.url).searchParams;
      const id = query.get('id');
      const ns = query.get('namespaceId');
      const path = query.get('path');
      switch (match?.[1]) {
        case 'resolve': {
          if (query.get('namespaceKind') === 'zone' && ns === pathZone && path === 'editions')
            return ok({
              namespaceId: ns,
              namespaceKind: 'zone',
              path,
              target: { family: 'zone-page', zoneId: ns, id: pathPage, route: path, title: zones[0]!.labels.en },
              primary: true,
              revision: 1,
            });
          const item = bindings.find(
            (row) =>
              path === (ns ? row.path : row.namespaceId === ROOT_NAMESPACE_ID ? row.path : 'npm/' + row.path) &&
              (!ns || ns === row.namespaceId),
          );
          return item ? ok(item) : missing;
        }
        case 'namespace': {
          const item = namespaces.find((row) => row.id === id);
          return item ? ok(item) : missing;
        }
        case 'namespaces':
          return ok({
            items: namespaces.filter((item) => item.ownerId === (query.get('ownerId') ?? storyAccountId())),
            next: null,
          });
        default: {
          const items = bindings.filter(
            (row) =>
              row.namespaceId === ns && (!id || row.target.id === id) && row.path.startsWith(query.get('prefix') ?? ''),
          );
          const start = query.get('after') ? PATH_PAGE_SIZE : 0;
          return ok({
            items: items.slice(start, start + PATH_PAGE_SIZE),
            next: items.length > start + PATH_PAGE_SIZE ? 'next' : null,
            canEdit: true,
          });
        }
      }
    },
  },
  {
    method: 'POST',
    path: '/v1/paths/commands',
    story: async ({ request }) => {
      if (!active) return;
      const { namespaces, bindings } = active;
      const command = (await request.json()) as PathCommand;
      if (command.action === 'create') {
        const item: PathNamespace = {
          ...namespaces[0]!,
          id: '019b37c0-182e-7000-8000-000000000403',
          grants: [],
          ownerId: command.ownerId ?? storyAccountId(),
          title: command.title,
          policy: command.policy,
          visibility: command.visibility,
        };
        namespaces.push(item);
        return ok(item);
      }
      if (command.action === 'update') {
        const item = namespaces.find((row) => row.id === command.id);
        return item
          ? ok(
              Object.assign(item, {
                title: command.title,
                grants: command.grants,
                visibility: command.visibility,
                version: command.version + 1,
              }),
            )
          : missing;
      }
      const inScope = bindings.filter((row) => row.namespaceId === command.namespaceId);
      const item = inScope.find((row) => row.path === command.path);
      if (command.action === 'claim') {
        if (item) return conflict;
        const { namespaceId, path, target } = command;
        const result = {
          namespaceId,
          path,
          target:
            target.family === 'zone-page' && target.zoneId === pathZone && target.id === pathPage
              ? { ...target, title: zones[0]!.labels.en, route: 'editions' }
              : target,
          revision: 1,
          primary: !inScope.some((row) => row.target.id === target.id),
        };
        bindings.push(result);
        return ok(result);
      }
      if (!item) return missing;
      const peers = inScope.filter((row) => row.target.id === item.target.id);
      if (command.action === 'retire') {
        if (item.primary && peers.length > 1) return conflict;
        bindings.splice(bindings.indexOf(item), 1);
        return ok({ retired: true });
      }
      if (command.action === 'rename') {
        if (inScope.some((row) => row.path === command.newPath)) return conflict;
        item.path = command.newPath;
      } else for (const row of peers) row.primary = row === item;
      item.revision++;
      return ok(item);
    },
  },
];
