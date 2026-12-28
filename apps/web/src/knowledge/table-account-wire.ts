import type { KernelClient } from '@rezics/client';
import { capacity, readTable, validTableName, type ResearchTable } from '@rezics/definitions/research-table';
import { isKnowledgeId } from './private-knowledge';

type Version = { tableId: string; versionId: string };
type Basis = { tableId: string; expectedVersionId: string };
export type TableSummary = Version & { name: string; rowCount: number; createdAt: string; savedAt: string };
export type TableFailure = {
  state: 'conflict' | 'not-found' | 'denied' | 'retired' | 'invalid' | 'expired' | 'unavailable' | 'uncertain';
};
export type TablePage = { state: 'page'; items: TableSummary[]; nextCursor: string | null };
export type TableRead = { state: 'ready'; summary: TableSummary; table: ResearchTable };
export type TableSaved = Version & { state: 'saved' };
export type TableIntent = { idempotencyKey: string } & (
  | { kind: 'create'; name: string; table: ResearchTable }
  | (Basis & { kind: 'revise'; table: ResearchTable })
  | (Basis & { kind: 'rename'; name: string })
  | (Basis & { kind: 'delete' })
);
type Query = { kind: 'list'; cursor?: string } | { kind: 'read'; tableId: string };
const pageLimit = 20;
const fetch = { cache: 'no-store', redirect: 'manual' } as const;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const only = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));
const cursor = (value: unknown): value is string => typeof value === 'string' && !!value && value.length <= 4096;

export function tableQuery(value: unknown): Query {
  if (record(value)) {
    if (value.kind === 'read' && only(value, ['kind', 'tableId']) && isKnowledgeId(value.tableId))
      return { kind: 'read', tableId: value.tableId };
    if (
      value.kind === 'list' &&
      only(value, ['kind', 'cursor']) &&
      (value.cursor === undefined || cursor(value.cursor))
    )
      return { kind: 'list', ...(value.cursor && { cursor: value.cursor }) };
  }
  throw new Error('Invalid research table selection');
}

function table(value: unknown): ResearchTable {
  if (!record(value) || !Array.isArray(value.rows) || value.rows.length > capacity)
    throw new Error('Invalid research table');
  return readTable(new TextEncoder().encode(JSON.stringify(value)));
}

export function tableIntent(value: unknown, idempotencyKey: string): TableIntent | null {
  if (!record(value) || value.idempotencyKey !== idempotencyKey) return null;
  const { kind, name, tableId, expectedVersionId } = value;
  try {
    if (kind === 'create' && only(value, ['idempotencyKey', 'kind', 'name', 'table']) && validTableName(name))
      return { idempotencyKey, kind, name, table: table(value.table) };
    if (!isKnowledgeId(tableId) || !isKnowledgeId(expectedVersionId)) return null;
    const basis = { idempotencyKey, tableId, expectedVersionId };
    const keys = [...Object.keys(basis), 'kind'];
    if (kind === 'revise' && only(value, [...keys, 'table'])) return { ...basis, kind, table: table(value.table) };
    if (kind === 'rename' && only(value, [...keys, 'name']) && validTableName(name)) return { ...basis, kind, name };
    if (kind === 'delete' && only(value, keys)) return { ...basis, kind };
  } catch {
    return null;
  }
  return null;
}

function summary(value: unknown): TableSummary {
  if (!record(value)) throw new Error('Invalid research table summary');
  const { tableId, versionId, name, rowCount, createdAt, savedAt } = value;
  if (
    !isKnowledgeId(tableId) ||
    !isKnowledgeId(versionId) ||
    !validTableName(name) ||
    typeof rowCount !== 'number' ||
    !Number.isInteger(rowCount) ||
    rowCount < 0 ||
    rowCount > capacity ||
    typeof createdAt !== 'string' ||
    !Number.isFinite(Date.parse(createdAt)) ||
    typeof savedAt !== 'string' ||
    !Number.isFinite(Date.parse(savedAt))
  )
    throw new Error('Invalid research table summary');
  return { tableId, versionId, name, rowCount, createdAt, savedAt };
}

export async function readAccountTable(
  client: KernelClient,
  accountId: string,
  query: Query,
): Promise<TableFailure | TablePage | TableRead> {
  const tables = client.accounts({ accountId }).knowledge.tables;
  const result =
    query.kind === 'read'
      ? await tables({ tableId: query.tableId }).get({ fetch })
      : await tables.get({ fetch, query: { limit: pageLimit, ...(query.cursor && { cursor: query.cursor }) } });
  if (result.status === 401 || result.status === 403) return { state: 'retired' };
  if (result.status === 404) return { state: 'not-found' };
  if (result.status === 409 || result.status === 400) return { state: 'expired' };
  const value: unknown = result.data;
  if (result.status !== 200 || result.error || !record(value)) return { state: 'unavailable' };
  if (query.kind === 'read') {
    const item = summary(value);
    const checked = table(value.table);
    if (item.tableId !== query.tableId || checked.rows.length !== item.rowCount) return { state: 'unavailable' };
    return { state: 'ready', summary: item, table: checked };
  }
  if (!Array.isArray(value.items) || value.items.length > pageLimit || !(value.next === null || cursor(value.next)))
    return { state: 'unavailable' };
  const items = value.items.map(summary);
  if (
    new Set(items.map((item) => item.tableId)).size !== items.length ||
    (value.next !== null && (!items.length || value.next === query.cursor))
  )
    return { state: 'unavailable' };
  return { state: 'page', items, nextCursor: value.next };
}

export async function writeAccountTable(
  client: KernelClient,
  accountId: string,
  change: TableIntent,
): Promise<TableSaved | TableFailure> {
  const tables = client.accounts({ accountId }).knowledge.tables;
  const options = { headers: { 'idempotency-key': JSON.stringify(change.idempotencyKey) }, fetch };
  function send() {
    if (change.kind === 'create') return tables.post({ name: change.name, table: change.table }, options);
    const target = tables({ tableId: change.tableId });
    const basis = { expectedVersionId: change.expectedVersionId };
    switch (change.kind) {
      case 'revise':
        return target.put({ ...basis, table: change.table }, options);
      case 'rename':
        return target.$rename.post({ ...basis, name: change.name }, options);
      case 'delete':
        return target.$erase.post(basis, options);
    }
  }
  const result = await send();
  if (result.status === 401) return { state: 'retired' };
  // A held table can still be read. Refusing this write must not close the owner's working copy.
  if (result.status === 403) return { state: 'denied' };
  if (result.status === 404) return { state: 'not-found' };
  if (result.status === 412) return { state: 'conflict' };
  if (result.status === 400 || result.status === 413 || result.status === 422) return { state: 'invalid' };
  const value: unknown = result.data;
  if (
    result.status !== 200 ||
    result.error ||
    !record(value) ||
    !isKnowledgeId(value.tableId) ||
    !isKnowledgeId(value.versionId) ||
    (change.kind !== 'create' && (value.tableId !== change.tableId || value.versionId === change.expectedVersionId))
  )
    return { state: 'uncertain' };
  return { state: 'saved', tableId: value.tableId, versionId: value.versionId };
}
