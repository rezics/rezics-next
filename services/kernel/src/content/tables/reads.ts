import { readTable } from '@rezics/definitions/research-table';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { routeOf } from '../../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../../tokens/cursor.ts';
import {
  KNOWLEDGE_PAGE_LIMIT,
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
  type KnowledgePageInput,
  type KnowledgeReadContext,
} from '../knowledge-model.ts';
import { personalAudience, personalReader } from '../knowledge-personal.ts';
import list from './list.sql';
import read from './read.sql';

type Summary = {
  table_id: string;
  version_id: string;
  name: string;
  row_count: number;
  created_at: Date;
  saved_at: Date;
};

function summary(row: Summary) {
  return {
    tableId: row.table_id,
    versionId: row.version_id,
    name: row.name,
    rowCount: row.row_count,
    createdAt: row.created_at.toISOString(),
    savedAt: row.saved_at.toISOString(),
  };
}

export async function readResearchTable(
  deps: KnowledgeDependencies,
  owner: string,
  id: string,
  context: KnowledgeReadContext,
) {
  const { route, read: select } = await personalReader(deps, owner, context);
  if (routeOf(id) !== route) throw new KnowledgeNotFoundError();
  const { anchor, value } = await select(async (client) => {
    const { rows } = await client.query<Summary & { table_bytes: Uint8Array }>(
      read.sql,
      nativeQueryValues(read, { route, owner, id }),
    );
    if (!rows[0]) throw new KnowledgeNotFoundError();
    return rows[0];
  });
  // Parse after releasing the connection. A locator is never a request for the referenced document.
  const table = readTable(value.table_bytes);
  if (table.rows.length !== value.row_count) throw new Error('Inconsistent stored research table');
  return { anchor, value: { ...summary(value), table } };
}

export async function listResearchTables(
  deps: KnowledgeDependencies,
  owner: string,
  input: KnowledgePageInput,
  context: KnowledgeReadContext,
) {
  const viewer = await personalReader(deps, owner, context);
  const { route } = viewer;
  const limit = input.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > KNOWLEDGE_PAGE_LIMIT) throw new KnowledgeInvalidInputError();
  const binding: CursorBinding = {
    operation: 'knowledge_table.list',
    parameters: { ...personalAudience(viewer), limit },
  };
  const now = deps.clock().getTime();
  const token = input.cursor === undefined ? null : decodeCursor(deps.tokens, binding, input.cursor, now);
  let before_at = 'infinity';
  let before_id = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  if (token) {
    if (!token.ok) {
      if (token.reason === 'expired') throw new KnowledgeStaleCursorError();
      throw new KnowledgeInvalidCursorError();
    }
    const [at, id] = token.after;
    if (
      token.after.length !== 2 ||
      typeof at !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(at) ||
      !Number.isFinite(Date.parse(at)) ||
      typeof id !== 'string' ||
      routeOf(id) !== route
    )
      throw new KnowledgeInvalidCursorError();
    before_at = at;
    before_id = id;
  }
  const { anchor, value: rows } = await viewer.read(
    async (client) =>
      (
        await client.query<Summary & { time_key: string }>(
          list.sql,
          nativeQueryValues(list, { route, owner, before_at, before_id, size: limit + 1 }),
        )
      ).rows,
  );
  if (token?.ok && token.epoch !== anchor.epoch) throw new KnowledgeStaleCursorError();
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return {
    anchor,
    value: {
      items: rows.slice(0, limit).map(summary),
      next: last
        ? encodeCursor(deps.tokens, binding, { epoch: anchor.epoch, after: [last.time_key, last.table_id] }, now)
        : null,
    },
  };
}
