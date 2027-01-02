import {
  planReads,
  platformRegistry,
  zonePageIndex,
  type CompositionDocument,
  type ZoneConfiguration,
} from '@rezics/composition';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { storyViewerId } from '../../../kernel/fake/identities';
import { configurationErrors } from '../../../features/zones/editor/model';
import type { ZoneConfigureInput, ZonePageResponse, ZonePublic } from '../../../zones/appearance';

export type RoutedZoneFixture = {
  id: string;
  privateSite?: boolean;
  publish?: 'denied' | 'fail-once' | 'lost-response';
  guestUnavailable?: string;
  guestPreparing?: string;
  guestDocument?: (page: ConfiguredPage) => CompositionDocument;
  advanceBeforeGuest?: string;
  advanceBeforePreview?: boolean;
  concurrentPage?: ConfiguredPage;
  /** Other visits commit these page lists immediately before successive saves. */
  concurrentVersions?: ConfiguredPage[][];
  concurrentAccess?: 'withdraw' | 'unlisted';
  ownerPageCursor?: string;
  /** Start from an already saved configuration. */
  created?: SavedConfiguration;
  scope?: readonly string[];
  /** Resolve a source-dependent example from the committed mounts, including an empty result after removal. */
  mountedReads?: (mounts: readonly string[]) => ZonePageResponse['reads'];
  /** Routes whose public example is already backed by a Storybook presentation. */
  recordedPage?: (route: string) => ZonePageResponse | undefined;
};

type ConfiguredPage = ZoneConfiguration['pages'][number];
type SavedConfiguration = ZoneConfigureInput & { zone: ZonePublic };

function carriedReads(original: ZonePageResponse | undefined, page: ConfiguredPage) {
  if (!original) return {};
  if (JSON.stringify(original.document) === JSON.stringify(page.document)) return original.reads;
  const before = planReads(platformRegistry, original.document as CompositionDocument, { subject: null });
  const after = planReads(platformRegistry, page.document, { subject: null });
  const originalKeys = new Map(Object.entries(before.reads).map(([key, read]) => [JSON.stringify(read), key]));
  return Object.fromEntries(
    Object.entries(after.reads).flatMap(([key, read]) => {
      const originalKey = originalKeys.get(JSON.stringify(read));
      return originalKey && Object.hasOwn(original.reads, originalKey) ? [[key, original.reads[originalKey]]] : [];
    }),
  );
}

function problem(status: number, code: string) {
  return Response.json({ status, code }, { status, headers: { 'cache-control': 'no-store' } });
}

export const ownerAuthorization = 'Bearer recorded-story-token';

/** Bound to one mounted story. The existing reader recordings own the initial documents and data. */
export function installRoutedZoneFixture(fixture: RoutedZoneFixture) {
  const previous = globalThis.fetch;
  const zonePath = `/v1/zones/${fixture.id}`;
  const readPath = `${zonePath}:readPage`;
  const owned = { ownerId: storyViewerId, deletedAt: null, restoreUntil: null };
  const initialScope = [...(fixture.scope ?? [])];
  async function recordedRead(request: Request, route: string) {
    if (!fixture.recordedPage) return previous(request);
    const page = fixture.recordedPage(route);
    return page ? Response.json(page) : problem(404, 'not_found');
  }

  async function readOriginal(reader: Request, route: string): Promise<ZonePageResponse> {
    const response = await recordedRead(
      new Request(`${storyKernelOrigin}${readPath}`, {
        method: 'POST',
        headers: reader.headers,
        body: JSON.stringify({ target: { route } }),
      }),
      route,
    );
    const page: ZonePageResponse | null = response.ok ? await response.json() : null;
    if (!page || page.zone.id !== fixture.id || page.template.scope !== 'route' || page.template.key !== route)
      throw new Error(`Zone ${fixture.id} is missing its recorded page for "${route}" (${response.status}).`);
    return page;
  }

  const recordings = new Map<string, ZonePageResponse>();
  let starting: Promise<SavedConfiguration> | undefined;
  async function start(request: Request): Promise<SavedConfiguration> {
    const home = await readOriginal(request, '');
    const routes = [...new Set(home.zone.navigation.map(({ route }) => route))].sort();
    const pages = await Promise.all(
      routes.map(async (route) => {
        const page = route ? await readOriginal(request, route) : home;
        const id = crypto.randomUUID();
        recordings.set(id, page);
        return { id, route, document: page.document as CompositionDocument };
      }),
    );
    const { labels, primaryLanguage, headerMode, avatar, headerArtwork } = home.zone;
    if (primaryLanguage === null) throw new Error('The recorded Zone has no disclosed primary language');
    const configuration: ZoneConfiguration = {
      labels,
      pages,
      scope: initialScope,
      primaryLanguage,
      ...(headerMode ? { headerMode } : {}),
      ...(home.zone.sidebar ? { sidebar: true } : {}),
      ...(avatar ? { avatarMediaId: avatar.id } : {}),
      ...(headerArtwork ? { headerArtworkMediaId: headerArtwork.id } : {}),
    };
    const errors = configurationErrors({ configuration, mounts: [] }, new Set(initialScope));
    if (errors.length)
      throw new Error(`Invalid recorded configuration for Zone ${fixture.id}: ${JSON.stringify(errors)}`);
    return {
      configuration,
      mounts: [],
      zone: fixture.privateSite ? { ...home.zone, visibility: 'private' } : home.zone,
    };
  }

  let saved = fixture.created ? structuredClone(fixture.created) : undefined;
  let withdrawn = false;
  const versions = structuredClone(fixture.concurrentVersions ?? []);
  let changed = !!saved || !!fixture.privateSite;
  const current = async (request: Request) => (saved ??= await (starting ??= start(request)));
  const receipts = new Map<string, { signature: string; zone: ZonePublic }>();

  let active = true;
  const ownerList = fixture.ownerPageCursor || fixture.created;
  let firstOwnerRead = true;
  let firstPublish = true;
  let deletedAt: string | null = null;
  let restoreUntil: string | null = null;
  const installed = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (!active || url.origin !== storyKernelOrigin) return previous(input, init);
      const request = new Request(input, init);
      const pathname = url.pathname;
      const method = request.method;
      const owner = request.headers.get('authorization') === ownerAuthorization;
      if (ownerList && pathname === '/v1/zones' && method === 'GET') {
        if (!owner) return problem(404, 'not_found');
        if (url.searchParams.get('deleted') === 'true') {
          const zones = saved && deletedAt ? [{ ...saved.zone, ...owned, deletedAt, restoreUntil }] : [];
          return Response.json({ zones, next: null });
        }
        if (fixture.ownerPageCursor) {
          const cursor = url.searchParams.get('cursor');
          if (!cursor) return Response.json({ zones: [], next: fixture.ownerPageCursor });
          if (cursor !== fixture.ownerPageCursor) return problem(409, 'stale_cursor');
          if (firstOwnerRead) {
            firstOwnerRead = false;
            return problem(503, 'dependency_unavailable');
          }
        }
        const state = await current(request);
        return Response.json({ zones: deletedAt ? [] : [{ ...state.zone, ...owned }], next: null });
      }
      if (
        ownerList &&
        ((pathname === zonePath && method === 'DELETE') || (pathname === zonePath + ':restore' && method === 'POST'))
      ) {
        if (!owner) return problem(404, 'not_found');
        const state = await current(request);
        if (request.headers.get('if-match') !== '"' + state.zone.revision + '"')
          return problem(412, 'precondition_failed');
        deletedAt = method === 'DELETE' ? new Date().toISOString() : null;
        restoreUntil = deletedAt ? new Date(Date.now() + 30 * 86400000).toISOString() : null;
        state.zone = { ...state.zone, revision: (BigInt(state.zone.revision) + 1n).toString() };
        changed = true;
        return Response.json({ zone: { ...state.zone, ...owned, deletedAt, restoreUntil } });
      }
      if (deletedAt && pathname.startsWith(zonePath)) {
        return problem(404, 'not_found');
      }
      if (pathname === '/v1/viewerActions' && method === 'POST' && owner) {
        const { resources } = (await request.clone().json()) as { resources?: { type: string; id: string }[] };
        if (resources?.length === 1 && resources[0]?.type === 'semantic.zone' && resources[0].id === fixture.id) {
          return Response.json({
            resources: [
              {
                type: 'semantic.zone',
                id: fixture.id,
                viewerActions: withdrawn
                  ? []
                  : [
                      { action: 'zone:configure', operations: ['zone.configure'] },
                      ...(fixture.publish === 'denied'
                        ? []
                        : [{ action: 'zone:publish', operations: ['zone.publish'] }]),
                    ],
              },
            ],
          });
        }
      }
      if (pathname === readPath && method === 'POST') {
        const { target } = (await request.clone().json()) as { target?: { route?: string } };
        const privateSite = saved ? saved.zone.visibility === 'private' : fixture.privateSite;
        if (!owner && privateSite) return problem(404, 'not_found');
        if (typeof target?.route !== 'string') {
          const result = await previous(input, init);
          if (!saved || !changed || !result.ok) return result;
          if (JSON.stringify(saved.configuration.scope) !== JSON.stringify(initialScope) || saved.mounts.length)
            return problem(404, 'not_found');
          return Response.json({ ...(await result.json()), zone: saved.zone });
        }
        const pages = saved?.configuration.pages;
        const page = pages?.[zonePageIndex(pages, target.route)];
        const recorded = page && recordings.get(page.id);
        if (
          !owner &&
          fixture.guestPreparing === target.route &&
          url.searchParams.get('cursor') !== 'retained-guest-preview'
        )
          return Response.json({ next: 'retained-guest-preview' }, { status: 202, headers: { 'retry-after': '1' } });
        if (!owner && fixture.guestUnavailable === (recorded?.template.key ?? target.route))
          return problem(404, 'not_found');
        if (
          saved &&
          ((!changed && fixture.advanceBeforePreview) || (!owner && fixture.advanceBeforeGuest === target.route))
        ) {
          saved.zone = { ...saved.zone, revision: (BigInt(saved.zone.revision) + 1n).toString() };
          changed = true;
        }
        if (!saved || !changed) return recordedRead(request, target.route);
        if (!page) return problem(404, 'not_found');
        let original = recorded;
        if (!original && fixture.created) {
          const response = await recordedRead(request, target.route);
          if (response.ok) original = await response.json();
        }
        if (fixture.mountedReads && original) original = { ...original, reads: fixture.mountedReads(saved.mounts) };
        const canCarryReads =
          JSON.stringify(saved.configuration.scope) === JSON.stringify(initialScope) &&
          (!!fixture.mountedReads || !saved.mounts.length);
        return Response.json({
          zone: saved.zone,
          profile: original?.profile ?? 'storybook:zone-settings',
          template: { scope: 'route', key: page.route },
          ...(page.route === target.route ? {} : { alias: target.route }),
          document: !owner && fixture.guestDocument ? fixture.guestDocument(page) : page.document,
          reads: canCarryReads ? carriedReads(original, page) : {},
        });
      }
      if (pathname !== `${zonePath}/configuration` && pathname !== `${zonePath}:publish`) return previous(input, init);
      if (!owner) return problem(404, 'not_found');
      const state = await current(request);
      if (method === 'GET') return Response.json({ ...state, zone: { ...state.zone, ...owned } });
      if (withdrawn) return problem(403, 'forbidden');
      if (method !== 'PUT' && method !== 'POST') return problem(405, 'invalid_request');
      if (method === 'POST' && fixture.publish === 'denied') return problem(403, 'forbidden');

      const body = await request.json();
      const key = request.headers.get('idempotency-key');
      const revision = request.headers.get('if-match');
      const signature = JSON.stringify([pathname, revision, body]);
      const receipt = key ? receipts.get(key) : undefined;
      if (receipt)
        return receipt.signature === signature
          ? Response.json({ zone: { ...receipt.zone, ...owned } })
          : problem(422, 'idempotency_conflict');
      const pages =
        method === 'PUT' &&
        (versions.shift() ??
          (fixture.concurrentPage && !changed
            ? [...state.configuration.pages, structuredClone(fixture.concurrentPage)].sort((a, b) =>
                a.route < b.route ? -1 : a.route > b.route ? 1 : 0,
              )
            : undefined));
      if (pages) {
        withdrawn = fixture.concurrentAccess === 'withdraw';
        if (fixture.concurrentAccess === 'unlisted') state.zone.visibility = 'unlisted';
        state.configuration = { ...state.configuration, pages };
        state.zone = {
          ...state.zone,
          revision: (BigInt(state.zone.revision) + 1n).toString(),
          navigation: pages.map(({ route }) => ({ route })),
        };
        changed = true;
      }
      if (revision !== `"${state.zone.revision}"`) return problem(412, 'precondition_failed');

      if (method === 'PUT') {
        const { configuration, mounts } = body as ZoneConfigureInput;
        const { labels, primaryLanguage, headerMode } = configuration;
        const navigation = configuration.pages.map(({ route }) => ({ route }));
        state.configuration = configuration;
        state.mounts = mounts;
        state.zone = { ...state.zone, labels, primaryLanguage, navigation };
        if (headerMode) state.zone.headerMode = headerMode;
        else delete state.zone.headerMode;
        if (configuration.sidebar) state.zone.sidebar = true;
        else delete state.zone.sidebar;
        if (state.zone.avatar?.id !== configuration.avatarMediaId) delete state.zone.avatar;
        if (state.zone.headerArtwork?.id !== configuration.headerArtworkMediaId) delete state.zone.headerArtwork;
      } else {
        if (firstPublish && fixture.publish === 'fail-once') {
          firstPublish = false;
          return problem(503, 'dependency_unavailable');
        }
        state.zone = { ...state.zone, visibility: (body as { visibility: ZonePublic['visibility'] }).visibility };
      }
      state.zone.revision = (BigInt(state.zone.revision) + 1n).toString();
      changed = true;
      if (key) receipts.set(key, { signature, zone: state.zone });
      if (method === 'POST' && firstPublish && fixture.publish === 'lost-response') {
        firstPublish = false;
        throw new TypeError('Lost the visibility response after commit');
      }
      return Response.json({ zone: { ...state.zone, ...owned } });
    },
    { preconnect: previous.preconnect },
  ) as typeof fetch;
  globalThis.fetch = installed;
  return () => {
    active = false;
    if (globalThis.fetch === installed) globalThis.fetch = previous;
  };
}
