import { emptyTable, readTable, validTableName, type ResearchTable } from '@rezics/definitions/research-table';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { knowledgeCreateAccount } from './knowledge-create-entry';
import { isRecord } from './languages';

const path = new RegExp(
  '^/v1/accounts/' + knowledgeCreateAccount + '/knowledge/tables(?:/([0-9a-f-]+)(:rename|:trash)?)?$',
);
const headers = { 'cache-control': 'private, no-store' };
const invalid = { status: 400, code: 'invalid_request', headers };
const missing = { status: 404, code: 'not_found', headers };
const stale = { status: 412, code: 'precondition_failed', headers };
const titles = [
  'Island crossings',
  'Winter timetable',
  'Harbour plans',
  'Chart revisions',
  'Tide records',
  'Coastguard logs',
  'Weather reports',
  'Travellers’ letters',
  'Sailings',
  'Pilot interviews',
  'Signal stations',
  'Museum cards',
  'Photographs',
  'County maps',
  'Notices to mariners',
  'Shipwrights',
  'Terminal surveys',
  'Light keepers',
  'Strait surveys',
  'Oral histories',
  'Island crossings',
  'Appendix sources',
];
const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
type Saved = {
  tableId: string;
  versionId: string;
  name: string;
  table: ResearchTable;
  createdAt: string;
  savedAt: string;
};
type Receipt = { input: string; tableId: string; versionId: string };
function summary({ table, ...entry }: Saved) {
  return { ...entry, rowCount: table.rows.length };
}
let active:
  | { items: Saved[]; trash: Saved[]; receipts: Map<string, Receipt>; conflict: boolean; lost: boolean }
  | undefined;

// This library is scoped to one story. Returning through Notes sees the same in-memory account.
export function prepareTableLibrary(example: ResearchTable) {
  const items = titles.map((name, index) => {
    const createdAt = new Date(Date.UTC(2026, 10, 25 - index, 9)).toISOString();
    const table: ResearchTable =
      index === 0
        ? example
        : {
            ...emptyTable,
            nextId: 2,
            rows: [
              {
                id: 1,
                title: name + ' · first draft',
                source: 'Archive box ' + (index + 1),
                year: 1950,
                finding: '',
                status: 'queue',
              },
            ],
          };
    return { name, tableId: id(8100 + index), versionId: id(8200 + index), createdAt, savedAt: createdAt, table };
  });
  const fixture = { items, trash: [] as Saved[], receipts: new Map<string, Receipt>(), conflict: true, lost: true };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

const answer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const visit = active;
  if (!visit) return;
  if (
    storyAccountId() !== knowledgeCreateAccount ||
    request.headers.get('authorization') !== 'Bearer recorded-story-token'
  )
    return { status: 403, code: 'forbidden', headers };
  const tableId = match?.[1];
  const action = match?.[2];
  const item = visit.items.find((entry) => entry.tableId === tableId);
  if (request.method === 'GET') {
    if (action) return invalid;
    if (tableId) return item ? { status: 200, headers, ...summary(item), table: item.table } : missing;
    const query = new URL(request.url).searchParams;
    const cursor = query.get('cursor');
    const limit = Number(query.get('limit') ?? 20);
    const start = cursor ? visit.items.findIndex((entry) => entry.tableId === cursor) + 1 : 0;
    if (cursor && !start) return { status: 400, code: 'invalid_cursor', headers };
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) return invalid;
    const page = visit.items.slice(start, start + limit);
    return {
      status: 200,
      headers,
      items: page.map(summary),
      next: start + page.length < visit.items.length ? page.at(-1)!.tableId : null,
    };
  }
  const key = request.headers.get('idempotency-key');
  const input: unknown = await request.json();
  if (!key || !isRecord(input) || visit !== active) return invalid;
  const signature = JSON.stringify([request.method, request.url, input]);
  const prior = visit.receipts.get(key);
  if (prior)
    return prior.input === signature
      ? { status: 200, headers, tableId: prior.tableId, versionId: prior.versionId }
      : { status: 422, headers, code: 'idempotency_conflict' };
  const savedAt = new Date().toISOString();
  const versionId = crypto.randomUUID();
  const target = tableId ?? crypto.randomUUID();
  const parse = () => readTable(new TextEncoder().encode(JSON.stringify(input.table)));
  if (!tableId) {
    if (request.method !== 'POST' || !validTableName(input.name)) return invalid;
    visit.items.unshift({ tableId: target, versionId, createdAt: savedAt, savedAt, name: input.name, table: parse() });
  } else {
    if (!item) return missing;
    if (tableId === id(8101) && visit.conflict && request.method === 'PUT') {
      visit.conflict = false;
      item.versionId = crypto.randomUUID();
      item.savedAt = savedAt;
      item.table = {
        ...item.table,
        rows: item.table.rows.map((row) => ({ ...row, finding: 'Winter service began in March.' })),
      };
    }
    if (item.versionId !== input.expectedVersionId) return stale;
    if (request.method === 'POST' && action === ':trash')
      visit.trash.push(...visit.items.splice(visit.items.indexOf(item), 1));
    else if (request.method === 'POST' && action === ':rename' && validTableName(input.name)) item.name = input.name;
    else if (request.method === 'PUT' && !action) item.table = parse();
    else return invalid;
    item.versionId = versionId;
    item.savedAt = savedAt;
  }
  visit.receipts.set(key, { input: signature, tableId: target, versionId });
  if (visit.lost && request.method === 'PUT') {
    visit.lost = false;
    return { status: 503, code: 'service_unavailable', headers };
  }
  return { status: 200, headers, tableId: target, versionId };
};
export const routes: FakeRoute[] = ['GET', 'POST', 'PUT'].map((method) => ({ method, path, story: answer }));
