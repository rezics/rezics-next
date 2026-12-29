import {
  isLibraryWrite,
  libraryShelfPageSize,
  type LibraryPreview,
  matchesLibraryQuery,
  type BindingEdit,
  type BindingLocation,
  type BindingPage,
  type BindingView,
  type LibraryChoice,
  type LibraryDesktopApi,
  type LibraryReceipt,
  type LibraryRef,
  type LibraryResource,
  type LibraryScope,
} from '@rezics/library-contract';

function id(n: number) {
  return '019e0d80-7b00-7225-b9b0-' + String(n).padStart(12, '0');
}
export const team: LibraryScope = 'organization:' + id(900);
const folder = (path: string): BindingLocation => ({ kind: 'folder', path });
const web = folder('/work/rezics-next/apps/web');
const personal: LibraryResource[] = [
  {
    id: id(20),
    revision: 1,
    kind: 'book',
    name: 'The river atlas',
    tags: ['Field notes'],
    targets: [{ kind: 'file', id: id(201), name: 'Illustrated edition' }],
  },
  {
    id: id(21),
    revision: 2,
    kind: 'project',
    name: 'Radio scripts',
    targets: [{ kind: 'folder', id: id(211), name: 'Fall season' }],
  },
];
const local: LibraryResource[] = [
  {
    id: id(1),
    revision: 4,
    kind: 'project',
    name: 'REZICS Next',
    description: 'Shared components for the website and the desktop application.',
    tags: ['Development', 'Monorepo'],
    targets: [
      { kind: 'folder', id: id(11), name: 'Web', repositoryId: id(2), relativePath: 'apps/web' },
      { kind: 'folder', id: id(12), name: 'Kernel', repositoryId: id(2), relativePath: 'services/kernel' },
      { kind: 'file', id: id(13), name: 'Handbook', repositoryId: id(2), relativePath: 'docs/README.md' },
    ],
  },
  {
    id: id(2),
    revision: 2,
    kind: 'repository',
    name: 'rezics-next',
    targets: [{ kind: 'repository', id: id(22), name: 'Source tree', url: 'https://github.com/rezics/rezics-next' }],
  },
  {
    id: id(3),
    revision: 3,
    kind: 'game',
    name: 'River valley',
    subjectId: id(950),
    description: 'Minecraft Java with the valley building pack.',
    targets: [
      { id: id(31), kind: 'minecraft', name: 'Building pack' },
      { id: id(32), kind: 'world', name: 'Pine cabin' },
      { id: id(33), kind: 'world', name: 'East marina' },
    ],
  },
  {
    id: id(4),
    revision: 1,
    kind: 'software',
    name: 'Blender',
    targets: [{ kind: 'tool', id: id(41), name: 'Sculpting workstation' }],
  },
  {
    id: id(5),
    revision: 1,
    kind: 'asset',
    name: 'Landscape studies',
    targets: [{ kind: 'file', id: id(51), name: 'Pencil sketches' }],
  },
  {
    id: id(6),
    revision: 3,
    kind: 'game',
    name: 'Roblox evening',
    targets: [{ kind: 'roblox', id: id(61), name: 'Meet friends', url: 'https://www.roblox.com/games/1818' }],
  },
  {
    id: id(7),
    revision: 1,
    kind: 'game',
    name: 'Harbor Pilot',
    targets: [{ kind: 'game', id: id(71), name: 'Local installation' }],
  },
];
const teamData: LibraryResource[] = [
  local[0]!,
  local[1]!,
  {
    id: id(8),
    revision: 4,
    kind: 'project',
    name: 'Design systems',
    targets: [{ kind: 'folder', id: id(81), name: 'Shared UI' }],
  },
];

export type Scenario =
  | 'studio'
  | 'component'
  | 'repair'
  | 'world'
  | 'offline'
  | 'withdrawn'
  | 'pages'
  | 'work'
  | 'changed'
  | 'manual';
export const initial: Partial<Record<Scenario, LibraryRef>> = {
  component: { scope: 'local', resourceId: id(1), targetId: id(11) },
  repair: { scope: 'local', resourceId: id(5) },
  world: { scope: 'local', resourceId: id(3), targetId: id(33) },
  withdrawn: { scope: team, resourceId: id(1) },
  changed: { scope: team, resourceId: id(1), targetId: id(11), revision: 3 },
};

export const teamSource: LibraryRef = { scope: team, resourceId: id(1) };
export const teamProject: LibraryRef = { scope: team, resourceId: id(8) };

const choices: LibraryChoice[] = [
  { location: { kind: 'minecraft', instanceId: 'valley' }, name: 'Valley build', detail: 'Fabric 1.21.4' },
  { location: { kind: 'minecraft', instanceId: 'survival' }, name: 'Weekend survival', detail: 'Vanilla 1.21.4' },
  { location: { kind: 'world', instanceId: 'valley', world: 'Pine cabin' }, name: 'Pine cabin', detail: 'Creative' },
  { location: { kind: 'world', instanceId: 'valley', world: 'East marina' }, name: 'East marina', detail: 'Creative' },
  {
    location: { kind: 'world', instanceId: 'survival', world: 'Spruce forest' },
    name: 'Spruce forest',
    detail: 'Survival',
  },
  { location: { kind: 'game', instanceId: 'game-harbor' }, name: 'Harbor Pilot', detail: 'Harbour edition' },
  { location: { kind: 'tool', instanceId: 'blender' }, name: 'Blender', detail: 'Local installation' },
];

function page<T>(items: T[], cursor?: string, size = 8): BindingPage<T> {
  const start = Number(cursor ?? 0);
  return { items: items.slice(start, start + size), next: items.length > start + size ? String(start + size) : null };
}

function copy(
  n: number,
  resource: number,
  target: number,
  location: BindingLocation,
  extras: Partial<BindingView> = {},
): BindingView {
  return {
    id: id(n),
    ref: { scope: 'local', resourceId: id(resource), targetId: id(target) },
    revision: 1,
    location,
    preferred: false,
    status: 'ready',
    ...extras,
  };
}

export function resourceFixture(
  scenario: Scenario,
  changed: () => void,
  device?: 'workstation' | 'laptop',
): LibraryDesktopApi {
  const resources = new Map<LibraryScope, LibraryResource[]>([
    ['local', scenario === 'offline' ? [] : [...local]],
    ['personal', [...personal]],
    [team, [...teamData]],
    ['organization:' + id(901), [teamData[2]!]],
  ]);
  if (scenario === 'work') {
    resources.set('local', [
      ...Array.from({ length: libraryShelfPageSize }, (_, index): LibraryResource => ({
        id: id(500 + index),
        name: 'Valley ' + (index + 1),
        kind: 'game',
        targets: [],
        revision: 1,
      })),
      local[0]!,
    ]);
  }
  if (scenario === 'pages')
    resources.get('local')!.push(
      ...Array.from({ length: 6 }, (_, i): LibraryResource => ({
        id: id(i + 300),
        name: i === 5 ? 'Winter garden' : 'Design sample ' + (i + 1),
        kind: 'asset',
        targets: [],
        revision: 1,
      })),
    );
  const bindings: BindingView[] = [
    copy(101, 1, 11, web, { branch: 'main', commit: 'ae3502ab618e6e4d4f9d7fc0614d204a3f5ade25' }),
    copy(102, 1, 11, folder('/work/feature/docs/apps/web'), { branch: 'docs/update' }),
    copy(103, 1, 11, folder('/review/next/apps/web'), { branch: 'review/navigation' }),
    copy(104, 2, 22, folder('/work/rezics-next'), { branch: 'main' }),
    copy(105, 5, 51, { kind: 'file', path: '/archive/landscapes/pencil.kra' }, { status: 'replaced' }),
    copy(106, 7, 71, { kind: 'game', instanceId: 'game-harbor' }),
    copy(107, 3, 31, { kind: 'minecraft', instanceId: 'valley' }),
  ];
  if (device) {
    resources.set('local', [local[5]!, { ...local[2]!, name: 'Island weekends', targets: [local[2]!.targets[0]!] }]);
    bindings.length = 0;
    if (device === 'workstation') {
      bindings.push(
        copy(108, 1, 11, web, { ref: { ...teamSource, targetId: id(11) } }),
        copy(109, 21, 211, folder('/work/audio/radio'), {
          ref: { scope: 'personal', resourceId: id(21), targetId: id(211) },
        }),
      );
    }
  }
  const plans = new Map<string, BindingEdit[]>();
  const commands = new Map<string, LibraryReceipt>();
  let n = 1000;
  function records(scope: LibraryScope) {
    if (scenario === 'work' && scope === 'personal') throw new Error('Personal library unavailable.');
    if (scenario === 'withdrawn' && scope === team)
      throw new Error('Team access ended. Switch to this device or your personal library.');
    if (!resources.has(scope)) resources.set(scope, []);
    return resources.get(scope)!;
  }
  function list(ref: LibraryRef) {
    return bindings.filter(
      (item) =>
        item.ref.scope === ref.scope && item.ref.resourceId === ref.resourceId && item.ref.targetId === ref.targetId,
    );
  }
  return {
    async teams(cursor) {
      if (scenario === 'manual')
        throw new Error('Team discovery needs optional account access. You can enter the ID below.');
      return page(
        [
          { id: id(901), displayName: 'Studio collective', handle: 'collective', owner: false },
          { id: id(902), displayName: null, handle: 'rivers-and-maps', owner: true },
          { id: id(900), displayName: 'Studio collective', handle: 'studio', owner: true },
        ],
        cursor,
        2,
      );
    },
    async find(query) {
      return page(
        records(query.scope).filter((item) => matchesLibraryQuery(item, query)),
        query.cursor,
        query.limit,
      );
    },
    async shelf(query) {
      const { items, next } =
        'resourceId' in query
          ? { items: records(query.scope).filter((item) => item.id === query.resourceId), next: null }
          : await this.find({ ...query, limit: libraryShelfPageSize });
      return {
        next,
        items: items.map((item) => {
          if (item.targets.length > 1)
            return {
              item,
              preview: {
                status: 'targets' as const,
                linked: item.targets
                  .filter((target) => list({ scope: query.scope, resourceId: item.id, targetId: target.id }).length)
                  .map((target) => target.id),
              },
            };
          if (!item.targets.length) return { item };
          const target = item.targets[0]!;
          if (target.kind === 'link' || target.kind === 'roblox') return { item };
          const available = list({ scope: query.scope, resourceId: item.id, targetId: target.id });
          const match =
            available.find((entry) => entry.preferred) ?? (available.length === 1 ? available[0] : undefined);
          const preview: LibraryPreview = !match
            ? { status: available.length ? 'ambiguous' : 'unbound' }
            : match.status === 'ready'
              ? { status: 'linked', bindingId: match.id, location: match.location }
              : { status: 'review' };
          return { item, preview };
        }),
      };
    },
    async get(scope, resourceId) {
      return records(scope).find((item) => item.id === resourceId) ?? null;
    },
    async save(change) {
      if (!isLibraryWrite(change)) throw new Error('Invalid Library change.');
      const receipt = commands.get(change.commandId);
      if (receipt) return receipt;
      const entries = records(change.scope);
      const index = entries.findIndex((item) => item.id === change.id);
      if ((entries[index]?.revision ?? 0) !== change.expectedRevision)
        throw new Error('A resource with this identity already exists or changed. Reload before saving.');
      const result = { id: change.id, revision: change.expectedRevision + 1 };
      if (change.draft)
        entries.splice(index === -1 ? entries.length : index, index === -1 ? 0 : 1, { ...change.draft, ...result });
      else entries.splice(index, 1);
      commands.set(change.commandId, result);
      changed();
      return result;
    },
    async list(ref, cursor) {
      return page(list(ref), cursor, 2);
    },
    async pick(kind) {
      return kind === 'file'
        ? { kind, path: '/work/sketches/pencil.kra' }
        : device === 'laptop'
          ? folder('/home/olivia/projects/next/apps/web')
          : web;
    },
    async identify(scope, location, cursor) {
      const refs = bindings
        .filter((item) => item.ref.scope === scope && JSON.stringify(item.location) === JSON.stringify(location))
        .map((item) => item.ref);
      return page(refs, cursor);
    },
    async match(ref, location) {
      const saved = list(ref).find((item) => JSON.stringify(item.location) === JSON.stringify(location));
      if (!saved) return { state: 'new' };
      return { ...saved, state: saved.ref.resourceId === ref.resourceId ? 'linked' : 'inherited' };
    },
    async discover(ref, root, cursor) {
      const target = records(ref.scope)
        .find((item) => item.id === ref.resourceId)
        ?.targets.find((target) => target.id === ref.targetId);
      const location: BindingLocation =
        target?.kind === 'file' ? { kind: 'file', path: root + '/README.md' } : folder(root + '/packages');
      return cursor
        ? { items: [{ location, evidence: 'Matching name in a subfolder' }], next: null }
        : { items: [], next: 'more', incomplete: true };
    },
    async choices(query) {
      return page(
        (device
          ? [
              {
                location: { kind: 'minecraft' as const, instanceId: 'game-cabin' },
                name: 'Cabin build',
                detail: 'Vanilla 1.21.4',
              },
              choices[5]!,
              choices[6]!,
            ]
          : choices
        ).filter(
          (item) =>
            item.location.kind === query.kind &&
            (!query.instanceId || ('instanceId' in item.location && item.location.instanceId === query.instanceId)) &&
            item.name.toLowerCase().includes(query.query?.toLowerCase() ?? ''),
        ),
        query.cursor,
      );
    },
    async plan(edits) {
      const planId = id(n++);
      plans.set(planId, edits);
      return { edits, planId, expiresAt: Date.now() + 300000 };
    },
    async apply(planId) {
      const edits = plans.get(planId);
      if (!edits) throw new Error('Check the link again.');
      return edits.map((edit) => {
        if (edit.action === 'bind') {
          const binding = {
            id: id(n++),
            ref: edit.ref,
            location: edit.location,
            status: 'ready' as const,
            preferred: false,
            revision: 1,
          };
          bindings.push(binding);
          return { status: 'saved' as const, id: binding.id };
        }
        const index = bindings.findIndex((item) => item.id === edit.id);
        const saved = bindings[index];
        if (!saved || saved.revision !== edit.revision) return { status: 'stale' as const };
        if (edit.action === 'remove') {
          bindings.splice(index, 1);
          return { status: 'removed' as const, id: edit.id };
        }
        if (edit.action === 'prefer') for (const item of list(edit.ref)) item.preferred = item.id === edit.id;
        if (edit.action === 'replace') Object.assign(saved, { location: edit.location, status: 'ready' });
        saved.revision++;
        return { status: 'saved' as const, id: edit.id };
      });
    },
    async resolve({ ref, bindingId }) {
      const current = records(ref.scope).find((item) => item.id === ref.resourceId);
      if (current?.revision !== ref.revision) return { status: 'changed' };
      const target = current?.targets.find((item) => item.id === ref.targetId);
      if (target?.url && target.kind !== 'repository')
        return { status: 'ready', location: { kind: 'url', url: target.url } };
      const available = list(ref);
      const binding = bindingId
        ? available.find((item) => item.id === bindingId)
        : (available.find((item) => item.preferred) ?? (available.length === 1 ? available[0] : undefined));
      if (!binding) return { status: bindingId ? 'missing' : available.length ? 'ambiguous' : 'unbound' };
      return binding.status === 'ready'
        ? { status: 'ready', location: binding.location, binding }
        : { status: binding.status };
    },
    async page(ref, source) {
      const item = await this.get(ref.scope, ref.resourceId);
      if (!item || item.revision !== ref.revision) return { status: 'changed' };
      return source === 'catalogue'
        ? item.subjectId
          ? { status: 'opened' }
          : { status: 'unavailable' }
        : item.targets.some((t) => t.kind === 'repository' && t.id === ref.targetId && t.url)
          ? { status: 'opened' }
          : { status: 'unavailable' };
    },
    async open(selection) {
      const result = await this.resolve(selection);
      if (result.status !== 'ready') return { status: 'unavailable' };
      return 'instanceId' in result.location ? { status: 'inspect', location: result.location } : { status: 'opened' };
    },
  };
}
