import type { PoolClient } from 'pg';
import { jsonParameter } from '../database/json.ts';
import {
  SPATIAL_BINDING_LIMIT,
  type SpatialAnchor,
  type SpatialBinding,
  type SpatialBindingFilter,
  type SpatialFrame,
  type SpatialScope,
} from './spatial-contract.ts';

type Query = Pick<PoolClient, 'query'>;
type BindingWrite = 'written' | 'conflict' | 'capacity';
type SpatialEntity = 'frame' | 'anchor' | 'binding';

export interface SpatialStore {
  readScope(kind: SpatialEntity, id: string): Promise<SpatialScope | null>;
  readFrame(id: string, versionId?: string, lock?: boolean): Promise<SpatialFrame | null>;
  readAnchor(id: string, versionId?: string, lock?: boolean): Promise<SpatialAnchor | null>;
  readBinding(id: string, versionId?: string, lock?: boolean): Promise<SpatialBinding | null>;
  appendFrame(frame: SpatialFrame, expectedVersionId: string | null): Promise<boolean>;
  appendAnchor(anchor: SpatialAnchor, expectedVersionId: string | null): Promise<boolean>;
  appendBinding(binding: SpatialBinding, expectedVersionId: string | null): Promise<BindingWrite>;
  deleteFrame(id: string, expectedVersionId: string): Promise<boolean>;
  deleteAnchor(id: string, expectedVersionId: string): Promise<boolean>;
  deleteBinding(id: string, expectedVersionId: string): Promise<boolean>;
  listBindings(filter: SpatialBindingFilter, after: string | null, limit: number): Promise<readonly SpatialBinding[]>;
}

type ScopeRow = {
  scopeKind: SpatialFrame['scope']['kind'];
  scopeId: string;
};
type FrameRow = Pick<SpatialFrame, 'id' | 'versionId' | 'definition'> & ScopeRow;
type AnchorRow = Pick<SpatialAnchor, 'id' | 'versionId' | 'selector'> & {
  frameId: string;
  frameVersionId: string;
};
type BindingRow = Pick<SpatialBinding, 'id' | 'versionId'> & {
  anchorId: string;
  anchorVersionId: string;
  sourceKind: SpatialBinding['source']['kind'];
  postId: string;
  threadId: string;
  sourceRevisionId: string;
};

function projectBinding(row: BindingRow): SpatialBinding {
  return {
    id: row.id,
    versionId: row.versionId,
    anchor: { id: row.anchorId, versionId: row.anchorVersionId },
    source: { kind: row.sourceKind, postId: row.postId, threadId: row.threadId, revisionId: row.sourceRevisionId },
  };
}

const bindingColumns = `
  b.id, v.version_id AS "versionId", b.anchor_id AS "anchorId", v.anchor_version_id AS "anchorVersionId",
  b.source_kind AS "sourceKind", b.post_id AS "postId", b.thread_id AS "threadId",
  v.source_revision_id AS "sourceRevisionId"`;
const bindingParents = `
  JOIN geo_spatial.anchor a ON a.id = b.anchor_id AND a.deleted_at IS NULL
  JOIN geo_spatial.frame f ON f.id = b.frame_id AND f.deleted_at IS NULL`;

function projectScope(scopeKind: ScopeRow['scopeKind'], scopeId: string): SpatialScope {
  return scopeKind === 'realm' ? { kind: scopeKind, realmId: scopeId } : { kind: scopeKind, accountId: scopeId };
}

const scopeLineages: Record<SpatialEntity, string> = {
  frame: 'FROM geo_spatial.frame f WHERE f.id = $1',
  anchor: 'FROM geo_spatial.anchor a JOIN geo_spatial.frame f ON f.id = a.frame_id WHERE a.id = $1',
  binding: 'FROM geo_spatial.binding b JOIN geo_spatial.frame f ON f.id = b.frame_id WHERE b.id = $1',
};

/** Command routing retains immutable scope after tombstones to permit receipt replay. */
async function readScope(client: Query, kind: SpatialEntity, id: string): Promise<SpatialScope | null> {
  const { rows } = await client.query<ScopeRow>(
    `SELECT f.scope_kind AS "scopeKind", f.scope_id AS "scopeId" ${scopeLineages[kind]}`,
    [id],
  );
  const row = rows[0];
  return row ? projectScope(row.scopeKind, row.scopeId) : null;
}

async function readFrame(client: Query, id: string, versionId: string | undefined, lock: boolean) {
  const { rows } = await client.query<FrameRow>(
    `SELECT f.id, v.version_id AS "versionId", f.scope_kind AS "scopeKind", f.scope_id AS "scopeId", v.definition
      FROM geo_spatial.frame f
      JOIN geo_spatial.frame_version v ON v.id = f.id AND v.version_id = COALESCE($2::uuid, f.current_version_id)
      WHERE f.id = $1 AND f.deleted_at IS NULL
      ${lock ? 'FOR UPDATE OF f' : ''}`,
    [id, versionId ?? null],
  );
  const row = rows[0];
  if (!row) return null;
  const { scopeKind, scopeId, ...frame } = row;
  return { ...frame, scope: projectScope(scopeKind, scopeId) };
}

async function readAnchor(client: Query, id: string, versionId: string | undefined, lock: boolean) {
  const { rows } = await client.query<AnchorRow>(
    `SELECT a.id, v.version_id AS "versionId", a.frame_id AS "frameId", v.frame_version_id AS "frameVersionId",
        v.selector
      FROM geo_spatial.anchor a
      JOIN geo_spatial.anchor_version v ON v.id = a.id AND v.version_id = COALESCE($2::uuid, a.current_version_id)
      JOIN geo_spatial.frame f ON f.id = a.frame_id AND f.deleted_at IS NULL
      WHERE a.id = $1 AND a.deleted_at IS NULL
      ${lock ? 'FOR UPDATE OF a FOR SHARE OF f' : ''}`,
    [id, versionId ?? null],
  );
  const row = rows[0];
  if (!row) return null;
  const { frameId, frameVersionId, ...anchor } = row;
  return { ...anchor, frame: { id: frameId, versionId: frameVersionId } };
}

async function readBinding(client: Query, id: string, versionId: string | undefined, lock: boolean) {
  const { rows } = await client.query<BindingRow>(
    `SELECT ${bindingColumns}
      FROM geo_spatial.binding b
      JOIN geo_spatial.binding_version v ON v.id = b.id AND v.version_id = COALESCE($2::uuid, b.current_version_id)
      ${bindingParents}
      WHERE b.id = $1 AND b.deleted_at IS NULL
      ${lock ? 'FOR UPDATE OF b FOR SHARE OF a, f' : ''}`,
    [id, versionId ?? null],
  );
  return rows[0] ? projectBinding(rows[0]) : null;
}

async function appendFrame(client: Query, frame: SpatialFrame, expectedVersionId: string | null): Promise<boolean> {
  const scope = frame.scope;
  const change =
    expectedVersionId === null
      ? `INSERT INTO geo_spatial.frame (id, current_version_id, scope_kind, scope_id)
          VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING RETURNING id`
      : `UPDATE geo_spatial.frame SET current_version_id = $2
          WHERE id = $1 AND scope_kind = $3 AND scope_id = $4
            AND deleted_at IS NULL AND current_version_id = $6 AND current_version_id <> $2
          RETURNING id`;
  const { rowCount } = await client.query(
    `WITH changed AS (${change})
      INSERT INTO geo_spatial.frame_version (id, version_id, definition)
      SELECT id, $2, $5 FROM changed`,
    [
      frame.id,
      frame.versionId,
      scope.kind,
      scope.kind === 'realm' ? scope.realmId : scope.accountId,
      jsonParameter(frame.definition),
      ...(expectedVersionId === null ? [] : [expectedVersionId]),
    ],
  );
  return rowCount === 1;
}

async function appendAnchor(client: Query, anchor: SpatialAnchor, expectedVersionId: string | null): Promise<boolean> {
  const change =
    expectedVersionId === null
      ? `INSERT INTO geo_spatial.anchor (id, current_version_id, frame_id)
          SELECT $1, $2, id FROM parent ON CONFLICT (id) DO NOTHING RETURNING id`
      : `UPDATE geo_spatial.anchor a SET current_version_id = $2 FROM parent
          WHERE a.id = $1 AND a.frame_id = parent.id AND a.deleted_at IS NULL
            AND a.current_version_id = $6 AND a.current_version_id <> $2
          RETURNING a.id`;
  const { rowCount } = await client.query(
    `WITH parent AS (
        SELECT f.id FROM geo_spatial.frame f
        JOIN geo_spatial.frame_version v ON v.id = f.id AND v.version_id = $4
        WHERE f.id = $3 AND f.deleted_at IS NULL FOR SHARE OF f
      ), changed AS (${change})
      INSERT INTO geo_spatial.anchor_version (id, version_id, frame_id, frame_version_id, selector)
      SELECT id, $2, $3, $4, $5 FROM changed`,
    [
      anchor.id,
      anchor.versionId,
      anchor.frame.id,
      anchor.frame.versionId,
      jsonParameter(anchor.selector),
      ...(expectedVersionId === null ? [] : [expectedVersionId]),
    ],
  );
  return rowCount === 1;
}

const liveBindingParents = `
  SELECT a.id, a.frame_id FROM geo_spatial.anchor a
  JOIN geo_spatial.anchor_version v ON v.id = a.id AND v.version_id = $4
  JOIN geo_spatial.frame f ON f.id = a.frame_id AND f.deleted_at IS NULL
  WHERE a.id = $3 AND a.deleted_at IS NULL FOR SHARE OF a, f`;

async function createBinding(client: Query, binding: SpatialBinding): Promise<BindingWrite> {
  // Partial unique indexes enforce both caps even when writers race or are retried.
  const { rows } = await client.query<{ result: BindingWrite }>(
    `WITH parent AS (${liveBindingParents}), slots AS (
        SELECT parent.id AS anchor_id, parent.frame_id,
          (SELECT slot FROM generate_series(1, $9::integer) AS slot
            WHERE NOT EXISTS (
              SELECT FROM geo_spatial.binding b
              WHERE b.deleted_at IS NULL AND b.frame_id = parent.frame_id AND b.frame_slot = slot
            ) ORDER BY slot LIMIT 1) AS frame_slot,
          (SELECT slot FROM generate_series(1, $9::integer) AS slot
            WHERE NOT EXISTS (
              SELECT FROM geo_spatial.binding b
              WHERE b.deleted_at IS NULL AND b.source_kind = $5 AND b.post_id = $6 AND b.source_slot = slot
            ) ORDER BY slot LIMIT 1) AS source_slot
        FROM parent
      ), changed AS (
        INSERT INTO geo_spatial.binding
          (id, current_version_id, anchor_id, frame_id, source_kind, post_id, thread_id, frame_slot, source_slot)
        SELECT $1, $2, anchor_id, frame_id, $5, $6, $7, frame_slot, source_slot
        FROM slots WHERE frame_slot IS NOT NULL AND source_slot IS NOT NULL
        ON CONFLICT DO NOTHING RETURNING id
      ), saved AS (
        INSERT INTO geo_spatial.binding_version (id, version_id, anchor_id, anchor_version_id, source_revision_id)
        SELECT id, $2, $3, $4, $8 FROM changed RETURNING id
      )
      SELECT CASE
        WHEN EXISTS (SELECT FROM saved) THEN 'written'
        WHEN EXISTS (SELECT FROM slots WHERE frame_slot IS NULL OR source_slot IS NULL) THEN 'capacity'
        ELSE 'conflict'
      END AS result`,
    [
      binding.id,
      binding.versionId,
      binding.anchor.id,
      binding.anchor.versionId,
      binding.source.kind,
      binding.source.postId,
      binding.source.threadId,
      binding.source.revisionId,
      SPATIAL_BINDING_LIMIT,
    ],
  );
  return rows[0]!.result;
}

async function reviseBinding(client: Query, binding: SpatialBinding, expectedVersionId: string): Promise<BindingWrite> {
  const { rowCount } = await client.query(
    `WITH parent AS (${liveBindingParents}), changed AS (
        UPDATE geo_spatial.binding b SET current_version_id = $2 FROM parent
        WHERE b.id = $1 AND b.anchor_id = parent.id AND b.source_kind = $5 AND b.post_id = $6 AND b.thread_id = $7
          AND b.deleted_at IS NULL AND b.current_version_id = $9 AND b.current_version_id <> $2
        RETURNING b.id
      )
      INSERT INTO geo_spatial.binding_version (id, version_id, anchor_id, anchor_version_id, source_revision_id)
      SELECT id, $2, $3, $4, $8 FROM changed`,
    [
      binding.id,
      binding.versionId,
      binding.anchor.id,
      binding.anchor.versionId,
      binding.source.kind,
      binding.source.postId,
      binding.source.threadId,
      binding.source.revisionId,
      expectedVersionId,
    ],
  );
  return rowCount === 1 ? 'written' : 'conflict';
}

async function deleteFrame(client: Query, id: string, expectedVersionId: string): Promise<boolean> {
  const { rows } = await client.query<{ changed: boolean }>(
    `WITH changed AS (
        UPDATE geo_spatial.frame SET deleted_at = statement_timestamp()
        WHERE id = $1 AND deleted_at IS NULL AND current_version_id = $2 RETURNING id, deleted_at
      ), retired AS (
        UPDATE geo_spatial.binding b SET deleted_at = changed.deleted_at FROM changed
        WHERE b.frame_id = changed.id AND b.deleted_at IS NULL
      )
      SELECT EXISTS (SELECT FROM changed) AS changed`,
    [id, expectedVersionId],
  );
  return rows[0]!.changed;
}

async function deleteAnchor(client: Query, id: string, expectedVersionId: string): Promise<boolean> {
  const { rows } = await client.query<{ changed: boolean }>(
    `WITH parent AS (
        SELECT f.id FROM geo_spatial.frame f JOIN geo_spatial.anchor a ON a.frame_id = f.id
        WHERE a.id = $1 AND f.deleted_at IS NULL FOR SHARE OF f
      ), changed AS (
        UPDATE geo_spatial.anchor a SET deleted_at = statement_timestamp() FROM parent
        WHERE a.id = $1 AND a.frame_id = parent.id AND a.deleted_at IS NULL AND a.current_version_id = $2
        RETURNING a.id, a.deleted_at
      ), retired AS (
        UPDATE geo_spatial.binding b SET deleted_at = changed.deleted_at FROM changed
        WHERE b.anchor_id = changed.id AND b.deleted_at IS NULL
      )
      SELECT EXISTS (SELECT FROM changed) AS changed`,
    [id, expectedVersionId],
  );
  return rows[0]!.changed;
}

async function deleteBinding(client: Query, id: string, expectedVersionId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE geo_spatial.binding SET deleted_at = statement_timestamp()
      WHERE id = $1 AND deleted_at IS NULL AND current_version_id = $2`,
    [id, expectedVersionId],
  );
  return rowCount === 1;
}

async function listBindings(client: Query, filter: SpatialBindingFilter, after: string | null, limit: number) {
  if (!Number.isInteger(limit) || limit < 1 || limit > SPATIAL_BINDING_LIMIT) {
    throw new RangeError('Invalid spatial binding scan limit');
  }
  const frame = 'frameId' in filter;
  const { rows } = await client.query<BindingRow>(
    `SELECT ${bindingColumns}
      FROM geo_spatial.binding b
      JOIN geo_spatial.binding_version v ON v.id = b.id AND v.version_id = b.current_version_id
      ${bindingParents}
      WHERE b.deleted_at IS NULL
        AND ${frame ? 'b.frame_id = $3' : 'b.post_id = $3 AND b.source_kind = $4'}
        AND ($1::uuid IS NULL OR b.id > $1)
      ORDER BY b.id LIMIT $2`,
    frame ? [after, limit, filter.frameId] : [after, limit, filter.source.postId, filter.source.kind],
  );
  return rows.map(projectBinding);
}

/** The caller owns the native snapshot, or a serializable command transaction for writes. */
export function createSpatialStore(client: Query): SpatialStore {
  return {
    readScope: (kind, id) => readScope(client, kind, id),
    readFrame: (id, versionId, lock = false) => readFrame(client, id, versionId, lock),
    readAnchor: (id, versionId, lock = false) => readAnchor(client, id, versionId, lock),
    readBinding: (id, versionId, lock = false) => readBinding(client, id, versionId, lock),
    appendFrame: (frame, expectedVersionId) => appendFrame(client, frame, expectedVersionId),
    appendAnchor: (anchor, expectedVersionId) => appendAnchor(client, anchor, expectedVersionId),
    appendBinding: (binding, expectedVersionId) =>
      expectedVersionId === null ? createBinding(client, binding) : reviseBinding(client, binding, expectedVersionId),
    deleteFrame: (id, expectedVersionId) => deleteFrame(client, id, expectedVersionId),
    deleteAnchor: (id, expectedVersionId) => deleteAnchor(client, id, expectedVersionId),
    deleteBinding: (id, expectedVersionId) => deleteBinding(client, id, expectedVersionId),
    listBindings: (filter, after, limit) => listBindings(client, filter, after, limit),
  };
}
