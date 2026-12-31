import {
  capacity,
  keys,
  readTable,
  tableNameLimit,
  validTableName,
  type ResearchTable,
  type Study,
} from '@rezics/definitions/research-table';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { changed, checkNext, cursor, invalid } from './knowledge-read.ts';
import { closed, id, result, tool, type AgentContext } from './runtime.ts';

export const batchSize = 10;
export const recordId = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
export const name = t.String({ minLength: 1, maxLength: tableNameLimit });
const fields = ['title', 'source', 'finding', 'year', 'status', 'reference', ...keys] as const;
const fixed = ['source', 'finding', 'year', 'reference'] as const;
const slots = [...fixed, ...keys] as const;
const window = t.Object(
  {
    tableId: id,
    versionId: id,
    fields: t.Optional(t.Array(t.Enum(fields), { minItems: 1, maxItems: fields.length, uniqueItems: true })),
    recordIds: t.Optional(t.Array(recordId, { minItems: 1, maxItems: batchSize, uniqueItems: true })),
    missing: t.Optional(t.Enum(slots)),
    offset: t.Optional(t.Integer({ minimum: 0, maximum: capacity - 1 })),
  },
  closed,
);
const summary = t.Object(
  {
    tableId: id,
    versionId: id,
    name,
    rowCount: t.Integer({ minimum: 0, maximum: capacity }),
    createdAt: t.String(),
    savedAt: t.String(),
  },
  closed,
);

export const noStore = { cache: 'no-store', redirect: 'manual' } as const;
export function accountTables(context: AgentContext) {
  return context.kernel().accounts({ accountId: context.account() }).knowledge.tables;
}

function checkedSummary(value: unknown) {
  if (
    !Value.Check(summary, value) ||
    !validTableName(value.name) ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    !Number.isFinite(Date.parse(value.savedAt))
  )
    changed('Unexpected research table summary. Refresh My tables.');
  return value;
}

async function listTables(context: AgentContext, page: { cursor?: string }) {
  const response = await accountTables(context).get({ query: { limit: 20, ...page }, fetch: noStore });
  const { items, next } = result(response);
  checkNext(next, page.cursor);
  if (
    response.status !== 200 ||
    !Array.isArray(items) ||
    items.length > 20 ||
    (!items.length && next !== null) ||
    new Set(items.map((item) => checkedSummary(item).tableId)).size !== items.length
  )
    changed('Unexpected research table page. Refresh My tables.');
  return { items, next };
}

export async function openTable(context: AgentContext, tableId: string) {
  const response = await accountTables(context)({ tableId }).get({ fetch: noStore });
  const { table, ...rest } = result(response);
  const item = checkedSummary(rest);
  if (response.status !== 200 || item.tableId !== tableId || table?.rows?.length !== item.rowCount)
    changed('Unexpected research table. Refresh My tables.');
  try {
    // Never rebuild a table from the projected fields. Reject an unsupported snapshot in full.
    return { item, table: readTable(new TextEncoder().encode(JSON.stringify(table))) };
  } catch {
    changed('Unsupported research table. Open the saved copy in Notes.');
  }
}

export function remaining(table: ResearchTable) {
  return Math.min(capacity - table.rows.length, Number.MAX_SAFE_INTEGER - table.nextId);
}

function fieldValue(row: Study, field: (typeof fields)[number]) {
  switch (field) {
    case 'title':
    case 'source':
    case 'finding':
    case 'year':
    case 'status':
    case 'reference':
      return row[field] ?? null;
    default:
      return row.answers?.[field] ?? null;
  }
}

function empty(row: Study, field: (typeof slots)[number]) {
  const value = fieldValue(row, field);
  return value === null || (typeof value === 'string' && !value.trim());
}

export type KnowledgeTableSelection = Static<typeof window>;
async function readWindow(context: AgentContext, input: KnowledgeTableSelection) {
  const { tableId, versionId, recordIds, missing, offset = 0 } = input;
  const selected = input.fields ?? (['title', 'status'] as const);
  if (recordIds && (input.offset !== undefined || missing))
    invalid('Choose recordIds or a window with an optional missing field.');
  const { item, table } = await openTable(context, tableId);
  if (item.versionId !== versionId) changed('The table changed. Select its current version again.');
  const properties = table.properties ?? [];
  const available = [...fixed, ...properties.map((p) => p.key)];
  const defined = new Set<string>(['title', 'status', ...available]);
  if ((missing && !available.includes(missing)) || selected.some((field) => !defined.has(field)))
    invalid('Choose a property key defined in this table.');
  const byId = new Map(table.rows.map((row) => [row.id, row]));
  const matches = recordIds
    ? recordIds.map((key) => byId.get(key) ?? invalid('A selected record number is missing. Check this table version.'))
    : missing
      ? table.rows.filter((row) => empty(row, missing))
      : table.rows;
  if (offset && offset >= matches.length) invalid('Choose a window inside this selection.');
  const end = offset + batchSize;
  return {
    ...item,
    remaining: remaining(table),
    properties,
    savedViewCount: table.views?.length ?? 0,
    matchCount: matches.length,
    rows: matches.slice(offset, end).map((row) => ({
      id: row.id,
      missing: available.filter((slot) => empty(row, slot)),
      values: Object.fromEntries(selected.map((field) => [field, fieldValue(row, field)] as const)),
    })),
    next: end < matches.length ? { ...input, offset: end } : null,
  };
}

export type KnowledgeTableWindow = Awaited<ReturnType<typeof readWindow>>;

export function tableReadTools(context: AgentContext) {
  return [
    tool(
      'knowledge_tables',
      'List up to 20 private account research tables in creation order. Names can repeat. Keep tableId and versionId together. Pass next as cursor until null. Restart an expired list.',
      t.Object({ cursor }, closed),
      (page) => listTables(context, page),
      { access: 'private', operations: ['knowledge_table.list'] },
    ),
    tool(
      'knowledge_table',
      'Read up to ten records from one exact private table version, including rows hidden in Web. Select fields by native key (default title and status). Each row identifies missing slots. Filter by one missing field and pass next unchanged, or request exact recordIds. Only include reference to see inert note locators. Never follows links or reads a note.',
      window,
      (input) => readWindow(context, structuredClone(input)),
      { access: 'private', operations: ['knowledge_table.read'] },
    ),
  ];
}
