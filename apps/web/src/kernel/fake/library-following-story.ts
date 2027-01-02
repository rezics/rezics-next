import { interfaceRealmAddress, interfaceRealmId, interfaceRealmTitle } from './realm-home-interface';
import { storyFollowPoint } from './follow-point';
import type { FakeRoute } from '../fake-modules.ts';
import type { FollowEdge } from '../../library/follow-transport';
import realmRecording from '../recorded/realm.json';
import followsRecording from '../recorded/library-follows.json';
import subjectRecording from '../recorded/subject.json';

export type LibraryFollowingStoryMode =
  | 'recorded'
  | 'realm-sources'
  | 'account-attribution'
  | 'account-changes'
  | 'none'
  | 'inactive-page'
  | 'kind-windows'
  | 'last-follow'
  | 'many'
  | 'unavailable'
  | 'error'
  | 'hidden'
  | 'unfollow-failure'
  | 'reading-preparing'
  | 'reading-no-destination'
  | 'reading-unavailable'
  | 'reading-denied'
  | 'reading-retired'
  | 'reading-long'
  | 'reading-current-source'
  | 'return-readmission'
  | 'same-cursor-retry'
  | 'native-zone'
  | 'publisher-pages'
  | 'realm-categories'
  | 'ambiguous'
  | 'namesakes'
  | 'zone-unavailable';

type ListAdmission = 'ready' | 'denied' | 'unavailable';
let mode: LibraryFollowingStoryMode = 'recorded';
let observation = 0;
let admission: ListAdmission = 'ready';
let readmitted = false;
let accountIdentity: 'original' | 'renamed' | 'withheld' = 'original';
let selectedTitle = followsRecording.follows[0]!.target.label;
let removed = new Set<string>();
let interrupted: string | null = null;
const listReads: { cursor: string | null; targetType: string | null }[] = [];

export const followingStoryCursor = 'following/native+page/2';
export const followingStorySpaceId = followsRecording.follows[0]!.targetId;
export const followingStoryCollectionId = followsRecording.follows[1]!.targetId;
export const followingStoryZoneId = '00000000-0000-4000-8000-000000000084';
export const followingStoryZoneTitle = 'A quiet reading zone';
export const followingStoryCategories = [
  { targetId: '0192f3a0-6c1e-7b2a-9d4e-000000000081', category: 'characters' },
  { targetId: '0192f3a0-6c1e-7b2a-9d4e-000000000082', category: 'works' },
  { targetId: '0192f3a0-6c1e-7b2a-9d4e-000000000083', category: 'concepts' },
] as const;

export function setLibraryFollowingStoryMode(next: LibraryFollowingStoryMode): void {
  mode = next;
  observation = 0;
  admission = 'ready';
  readmitted = false;
  accountIdentity = 'original';
  selectedTitle = followsRecording.follows[0]!.target.label;
  removed = new Set();
  interrupted = null;
  listReads.length = 0;
}

/** Explicit story transitions; they never impersonate a product command or store a prior page. */
export function setFollowingAccountIdentity(identity: typeof accountIdentity) {
  accountIdentity = identity;
}

export function setLibraryFollowingStoryAdmission(next: ListAdmission): void {
  if (admission !== 'ready' && next === 'ready') readmitted = true;
  admission = next;
}

export function libraryFollowingStoryReads() {
  return [...listReads];
}

function zoneRow(targetId = followingStoryZoneId, label = followingStoryZoneTitle): FollowEdge {
  return {
    targetId,
    targetType: 'zone',
    state: 'following',
    reason: 'explicit',
    updatedAt: followsRecording.follows[0]!.updatedAt,
    ownerId: '00000000-0000-4000-8000-000000000001',
    target: {
      id: targetId,
      type: 'zone',
      label,
    },
    destination: { kind: 'zone', zoneId: targetId },
  };
}

/** Use the installed FULL wire shapes: Subjects have language-tagged labels, other targets plain labels. */
function nativeRows(): FollowEdge[] {
  const rows: FollowEdge[] = followsRecording.follows.map((source) => ({
    targetId: source.targetId,
    targetType: source.targetType as FollowEdge['targetType'],
    state: source.state as FollowEdge['state'],
    reason: source.reason as FollowEdge['reason'],
    updatedAt: source.updatedAt,
    ownerId: '00000000-0000-4000-8000-000000000001',
    target:
      source.targetType === 'subject'
        ? {
            id: source.target.id,
            type: source.target.type,
            types: ['schema:Book'],
            label: { value: source.target.label, language: 'en' },
            creativeWork: true,
            cover: null,
          }
        : { id: source.target.id, type: source.target.type, label: source.target.label },
  }));
  if (mode === 'account-changes') {
    const original = rows[2]!;
    return [
      {
        ...original,
        reason: 'explicit',
        ...(accountIdentity === 'withheld'
          ? { target: null }
          : {
              accountHandle: accountIdentity === 'original' ? 'minac' : 'minareads',
              target: { id: '0192f3a0-6c1e-7b2a-9d4e-000000000022', kind: 'actor', displayName: 'Mina Chen' },
            }),
      },
      {
        ...original,
        reason: 'explicit',
        targetId: '0192f3a0-6c1e-7b2a-9d4e-000000000023',
        updatedAt: '2026-09-07T12:32:00.000Z',
        accountHandle: accountIdentity === 'withheld' ? 'minac' : 'mchen',
        target: { id: '0192f3a0-6c1e-7b2a-9d4e-000000000024', kind: 'actor', displayName: 'Mina Chen' },
      },
      {
        ...original,
        reason: 'explicit',
        targetId: '0192f3a0-6c1e-7b2a-9d4e-000000000025',
        updatedAt: '2025-04-08T08:00:00.000Z',
        target: null,
      },
    ];
  }
  if (mode === 'namesakes') {
    const label = 'A field guide to the quiet libraries and reading rooms of the northern islands';
    return rows.slice(0, 2).map((row) => ({
      ...row,
      target: { id: row.targetId, type: row.targetType, label },
    }));
  }
  if (mode === 'ambiguous') {
    const first = zoneRow();
    return [
      first,
      zoneRow('00000000-0000-4000-8000-000000000085'),
      ...rows.slice(0, 2).map((row) => ({ ...row, target: null })),
    ];
  }
  if (mode === 'publisher-pages') {
    const base = {
      targetType: 'page',
      state: 'following',
      reason: 'explicit',
      updatedAt: rows[0]!.updatedAt,
      ownerId: rows[0]!.ownerId,
    } as const;
    const publishers = [
      'Lantern Press',
      'Lantern Press',
      null,
      'Garden Notes',
      'A Field Guide to the Reading Rooms of the Northern Islands',
      'Handbound',
      'The Bookbinder',
      '森の図書室',
      'Small Edition',
      'Winter Almanac',
      'Copperplate',
      'Harbor Atlas',
      'River Street Books',
      'Les heures de lecture',
      'New Leaf',
      'The Cartographers',
      'Folio',
      'Open Shelves',
      '市集週刊',
      'Quiet Corners',
      'After Hours Review',
    ];
    for (const [index, label] of publishers.entries()) {
      const targetId = '0192f3a0-6c1e-7b2a-9d4e-' + String(85 + index).padStart(12, '0');
      rows.push({
        ...base,
        targetId,
        target: label ? { id: targetId, type: 'page', label } : null,
        destination: label ? { kind: 'page', pageId: targetId } : { kind: 'unavailable' },
      });
    }
  }
  if (mode === 'native-zone') rows.unshift(zoneRow());
  if (mode === 'realm-sources') {
    rows.push({
      ...rows[0]!,
      targetId: interfaceRealmId,
      target: { id: interfaceRealmId, type: 'realm', label: interfaceRealmTitle },
    });
  }
  if (mode === 'realm-categories') {
    const base = {
      targetType: 'realm_category',
      state: 'following',
      reason: 'explicit',
      updatedAt: rows[0]!.updatedAt,
      ownerId: rows[0]!.ownerId,
    } as const;
    for (const { targetId } of followingStoryCategories)
      rows.push({
        ...base,
        targetId,
        target: { id: targetId, type: 'realm_category', label: followsRecording.follows[0]!.target.label },
      });
    rows.push({ ...base, targetId: '0192f3a0-6c1e-7b2a-9d4e-000000000084', target: null });
  }
  if (mode === 'zone-unavailable') {
    const hidden = zoneRow('00000000-0000-4000-8000-000000000085');
    return [
      { ...zoneRow(), destination: { kind: 'unavailable' } },
      { ...hidden, target: null },
    ];
  }
  return [
    ...rows,
    {
      targetId: subjectRecording.summary.id,
      targetType: 'subject',
      state: 'following',
      reason: 'explicit',
      updatedAt: followsRecording.follows[2]!.updatedAt,
      ownerId: rows[0]!.ownerId,
      target: {
        ...subjectRecording.summary,
        cover: {
          ...subjectRecording.summary.cover,
          variants: subjectRecording.summary.cover.variants.map((variant) => ({ ...variant, format: 'webp' as const })),
        },
      },
    },
  ];
}

function fullFollowingProjection(follow: FollowEdge) {
  if (follow.targetType === 'realm_category') {
    const shelf = followingStoryCategories.find(({ targetId }) => targetId === follow.targetId);
    return {
      ...follow,
      destination: shelf
        ? { kind: 'realm_category' as const, realmId: followingStorySpaceId, category: shelf.category }
        : { kind: 'unavailable' as const },
    };
  }
  if (follow.targetType !== 'realm') return follow;
  if (mode === 'reading-no-destination')
    return { ...follow, destination: { kind: 'unavailable' }, actions: { status: 'unavailable' } } satisfies FollowEdge;
  return {
    ...follow,
    destination: {
      kind: 'realm',
      realmId: follow.targetId,
      address: follow.targetId === interfaceRealmId ? interfaceRealmAddress : realmRecording.realm.address,
    },
    actions: {
      status: 'available',
      resourceType: 'community.realm',
      resourceId: follow.targetId,
      viewerActions: [{ action: 'realm:join', operations: ['realm.join', 'realm.leave'] }],
    },
  } satisfies FollowEdge;
}

function page(follows: FollowEdge[], next: string | null, targetType: string | null) {
  // The synthetic producer selects the population, rather than teaching the browser to filter a mixed page.
  const rows = follows.filter(
    (follow) => !removed.has(follow.targetId) && (!targetType || follow.targetType === targetType),
  );
  return { status: 200, follows: rows.map(fullFollowingProjection), next };
}

function list(request: Request) {
  const query = new URL(request.url).searchParams;
  const targetType = query.get('targetType');
  // The shell's smaller community lists use the same endpoint as the 20-row directory.
  if (query.get('limit') === '20') listReads.push({ cursor: query.get('cursor'), targetType });
  if (mode === 'unavailable' || admission === 'unavailable')
    return { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
  if (admission === 'denied') return { status: 403, code: 'forbidden' };
  if (mode === 'error')
    return { status: 500, type: 'https://rezics.com/problems/internal_error', code: 'internal_error' };
  const accountKind = query.get('accountKind');
  if (
    accountKind !== null &&
    (targetType !== 'subject' ||
      (mode !== 'account-attribution' && mode !== 'account-changes') ||
      accountKind !== 'actor')
  )
    return page([], null, targetType);
  const base = nativeRows();
  if (mode === 'reading-long' || mode === 'reading-current-source' || (mode === 'return-readmission' && readmitted)) {
    observation++;
    selectedTitle =
      mode === 'reading-long'
        ? '長い夜にゆっくり読む本を探している人たちのための、長い名前を持つ静かな読書コミュニティ '.repeat(3)
        : mode === 'return-readmission'
          ? 'A quiet space, open again'
          : `Current community observation ${observation}`;
    return page(
      base.map((follow) =>
        follow.targetType === 'realm'
          ? { ...follow, target: { id: follow.targetId, type: 'realm', label: selectedTitle } }
          : follow,
      ),
      null,
      targetType,
    );
  }
  if (mode === 'account-attribution') {
    const subjectId = followsRecording.follows[2]!.targetId;
    const result = page(accountKind ? base.filter((row) => row.targetId === subjectId) : base, null, targetType);
    return {
      ...result,
      follows: result.follows.map((follow) =>
        follow.targetId === subjectId
          ? {
              ...follow,
              accountHandle: 'minac',
              target: { id: '0192f3a0-6c1e-7b2a-9d4e-000000000022', kind: 'actor', displayName: 'Mina Chen · 陳敏' },
            }
          : follow,
      ),
    };
  }
  if (mode === 'none') return page([], null, targetType);
  if (mode === 'publisher-pages') {
    const targets = base.filter((row) => !targetType || row.targetType === targetType);
    if (query.get('cursor') === followingStoryCursor) return page(targets.slice(20), null, targetType);
    return page(targets.slice(0, 20), targets.length > 20 ? followingStoryCursor : null, targetType);
  }
  if (mode === 'kind-windows' && (targetType === 'subject' || targetType === 'zone')) {
    const targets =
      targetType === 'zone'
        ? [zoneRow(), zoneRow('00000000-0000-4000-8000-000000000085', 'After-hours book club')]
        : base.filter((row) => row.targetType === 'subject');
    const cursor = query.get('cursor');
    if (cursor === followingStoryCursor) return page([], 'following/native+page/3', targetType);
    if (cursor === 'following/native+page/3') return page(targets.slice(1), null, targetType);
    return page(targets.slice(0, 1), followingStoryCursor, targetType);
  }
  if (mode === 'inactive-page')
    return query.get('cursor') === 'next-page'
      ? page(base, null, targetType)
      : page(
          base.map((follow) => ({ ...follow, state: 'unfollowed' })),
          'next-page',
          targetType,
        );
  if (mode === 'last-follow')
    return page(
      base.filter((follow) => follow.targetId === followsRecording.follows[2]!.targetId),
      null,
      targetType,
    );
  if (mode === 'hidden')
    return page(
      base.map((follow, index) => (index < 2 ? { ...follow, target: null } : follow)),
      null,
      targetType,
    );
  if (mode === 'many') {
    if (query.get('cursor') === 'next-page') return page(base, null, targetType);
    return page(longRows(base), 'next-page', targetType);
  }
  return page(
    base,
    mode === 'same-cursor-retry' || mode === 'native-zone' ? 'following/native+page/3' : null,
    targetType,
  );
}

function longRows(base: FollowEdge[]) {
  return Array.from({ length: 20 }, (_, index): FollowEdge => {
    const source = base[index % base.length]!;
    const targetId = `0192f3a0-6c1e-7b2a-9d4e-${String(index + 1).padStart(12, '0')}`;
    const label = `Following item ${index + 1}`;
    return {
      ...source,
      targetId,
      target:
        source.targetType === 'subject'
          ? {
              id: targetId,
              type: 'schema:Book',
              types: ['schema:Book'],
              label: { value: label, language: 'en' },
              creativeWork: true,
              cover: null,
            }
          : { id: targetId, type: source.targetType, label },
    };
  });
}

function basicFollow({ targetId, targetType, ownerId, reason, state, updatedAt }: FollowEdge) {
  return { targetId, targetType, ownerId, reason, state, updatedAt };
}

function findRow(targetId: string) {
  const base = nativeRows();
  return (
    base.find((row) => row.targetId === targetId) ??
    (mode === 'many' ? longRows(base).find((row) => row.targetId === targetId) : undefined)
  );
}

export const routes: FakeRoute[] = [
  ...['GET', 'PATCH'].map((method): FakeRoute => ({
    method,
    path: /^\/v1\/follows\/([^/]+)$/,
    story: ({ request, match }) => {
      const context = (globalThis as typeof globalThis & { __rezicsStoryContext?: { url?: string } })
        .__rezicsStoryContext;
      if (!context?.url || !new URL(context.url, 'https://rezics.local').pathname.endsWith('/library/following'))
        return;
      const found = match && findRow(match[1]!);
      if (!found || removed.has(found.targetId)) return;
      const publicFollow = found.targetId === followingStoryCollectionId;
      return storyFollowPoint(
        removed,
        request,
        request.method === 'GET' && new URL(request.url).searchParams.get('view') === 'FULL'
          ? fullFollowingProjection(found)
          : basicFollow(found),
        publicFollow ? 'public' : 'private',
        mode === 'many' && publicFollow,
      );
    },
  })),
  {
    method: 'GET',
    path: `/v1/realms/${followingStorySpaceId}`,
    story: () => {
      if (mode === 'reading-preparing') return new Promise(() => {});
      if (mode === 'reading-unavailable') return { status: 503, code: 'unavailable' };
      if (mode === 'reading-denied') return { status: 403, code: 'forbidden' };
      if (mode === 'reading-retired') return { status: 410, code: 'gone' };
      return {
        status: 200,
        realm: {
          ...realmRecording.realm,
          realmId: followingStorySpaceId,
          title: selectedTitle,
          ...(mode === 'reading-no-destination' ? { address: null } : {}),
        },
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/publication-places/${followingStorySpaceId}/threads`,
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      if (query.get('kind') !== 'discussion' || query.has('cursor')) return;
      return {
        status: 200,
        placeId: followingStorySpaceId,
        threads: [],
        pinnedThreads: [],
        next: null,
        rankRefreshedAt: null,
      };
    },
  },
  { method: 'GET', path: '/v1/follows', story: ({ request }) => list(request) },
  {
    method: 'PUT',
    path: /^\/v1\/follows\/([^/]+)$/,
    story: ({ request, match }) => {
      const targetId = match?.[1];
      if (!targetId || !removed.has(targetId)) return;
      const row = findRow(targetId);
      if (!row || new URL(request.url).searchParams.get('audience') !== 'private') return { status: 400 };
      if (mode === 'ambiguous') {
        const key = request.headers.get('idempotency-key');
        if (!interrupted) {
          interrupted = key;
          return { status: 503 };
        }
        if (key !== interrupted) return { status: 409 };
        interrupted = null;
      }
      removed.delete(targetId);
      return storyFollowPoint(removed, request, { ...basicFollow(row), reason: 'explicit' });
    },
  },
  {
    method: 'DELETE',
    path: /^\/v1\/follows\/[^/]+$/,
    story: ({ request }) => {
      if (mode === 'unfollow-failure')
        return { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
      const targetId = decodeURIComponent(new URL(request.url).pathname.split('/').at(-1)!);
      const found = findRow(targetId);
      if (!found) return;
      removed.add(targetId);
      return storyFollowPoint(removed, request, { ...basicFollow(found), state: 'unfollowed' });
    },
  },
];
