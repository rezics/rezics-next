import { curatedCollectionFields } from '../fixtures/collection-subject';
import type { FakeRoute } from '../fake-modules.ts';
import { settingsCollection } from './collection-page-stories';

const stamp = '2026-10-01T00:00:00.000Z';
const rows = [
  { id: 'settings-collection-1', title: 'Books to revisit', visibility: 'private' as const, revision: 3 },
  {
    id: 'settings-collection-conflict',
    title: 'An unusually long Collection title that should wrap cleanly across the available settings column',
    visibility: 'public' as const,
    revision: 9,
  },
  { id: 'settings-collection-3', title: 'Weekend reading', visibility: 'unlisted' as const, revision: 2 },
];
const record = (row: (typeof rows)[number]) => ({
  ...row,
  description: null,
  curatorAccountId: 'story-viewer',
  ...curatedCollectionFields(),
  allowedVisibilityActions: ['private', 'unlisted', 'public'].filter((value) => value !== row.visibility),
  state: 'active',
  memberCount: 0,
  orderEpoch: 0,
  createdAt: stamp,
  updatedAt: stamp,
});

// Match only the Settings owner's request before the general catalogue's curator listing.
function ownerRequest(request: Request) {
  return request.headers.has('authorization') && new URL(request.url).searchParams.get('ownerManagement') === 'true';
}

function ownerPage({ request }: { request: Request }) {
  const params = new URL(request.url).searchParams;
  const managed = settingsCollection();
  const ownerAccountId = managed?.curatorAccountId ?? 'story-viewer';
  if (!ownerRequest(request) || params.get('curatorAccountId') !== ownerAccountId) return;
  // Library owns FULL directory and navigation reads, including previews with the same 20-row limit.
  if (params.get('view') === 'FULL') return;
  if (params.get('limit') !== '20' || params.has('cursor')) return { status: 400, code: 'invalid_request' };
  return {
    status: 200,
    ownerManagement: 'owner',
    ownerAccountId,
    collections: managed
      ? [
          managed,
          {
            id: 'dynamic-settings-liked',
            curatorAccountId: ownerAccountId,
            membershipKind: 'dynamic',
            builtinKind: 'liked',
            builtin: { kind: 'liked' },
            visibility: 'private',
            allowedVisibilityActions: [],
          },
        ]
      : rows.map(record),
    next: null,
  };
}

type RowRequest = { request: Request; match: RegExpExecArray | null };

function ownerRow({ request, match }: RowRequest) {
  if (!ownerRequest(request)) return;
  return rows.find((row) => row.id === match?.[1]);
}

function currentRow(context: RowRequest) {
  const row = ownerRow(context);
  if (!row || new URL(context.request.url).searchParams.get('view') !== 'FULL') return;
  return { status: 200, collection: record(row) };
}

async function saveVisibility(context: RowRequest) {
  const row = ownerRow(context);
  if (!row) return;
  const change: unknown = await context.request.json();
  if (
    !context.request.headers.has('idempotency-key') ||
    !change ||
    typeof change !== 'object' ||
    !('revision' in change) ||
    !('visibility' in change) ||
    (change.visibility !== 'private' && change.visibility !== 'unlisted' && change.visibility !== 'public')
  )
    return { status: 400, code: 'invalid_request' };
  if (change.revision !== row.revision || row.id === 'settings-collection-conflict')
    return { status: 409, type: 'https://rezics.com/problems/conflict', code: 'conflict' };
  return { status: 200, collection: record({ ...row, visibility: change.visibility, revision: row.revision + 1 }) };
}

const detail = /^\/v1\/collections\/(settings-collection-[^/]+)$/;
export const routes: FakeRoute[] = [
  { method: 'GET', path: '/v1/collections', story: ownerPage, fixture: ownerPage },
  { method: 'PATCH', path: detail, story: saveVisibility, fixture: saveVisibility },
  { method: 'GET', path: detail, story: currentRow, fixture: currentRow },
];
