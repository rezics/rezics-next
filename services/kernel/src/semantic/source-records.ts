import { declareAuthoredHistory } from './account-erasure-roles.ts';
import { t } from 'elysia';
import { Value } from 'typebox/value';
import type { Source } from '@rezics/definitions/bulk';
import type { Pool, PoolClient } from 'pg';
import { principalCommandIdentity, noEffect, runCommand, type CommandAuthorization } from '../command/command.ts';
import { isSpdxLicense } from '../content/document.ts';
import { importedTupleRouteOf } from './adapters/imported-route.ts';
import { CommandUnavailableError } from '../command/command.ts';
import type { AccountActor } from '../request/access.ts';
import { partitionOf } from '../route/route.ts';
import { withReadTransaction } from './read.ts';
import writeMetadata from './source-records-write.sql';

export type SourceRecord = {
  name: string;
  url: string;
  licence?: { id: string; url?: string };
  attribution?: string;
};
export type SourceRecordMetadataCommand = {
  source: string;
  external_id: string;
  metadata: SourceRecord;
  expected_metadata_revision: number | null;
};
export type SourceRecordMetadataResult = {
  record: SourceRecord;
  metadata_revision: number;
  effect: 'filled' | 'corrected' | 'noEffect';
};

const scalar = (maximum: number) => t.String({ minLength: 1, maxLength: maximum });
export const SourceRecordSchema = t.Object(
  {
    name: scalar(255),
    url: scalar(2048),
    licence: t.Optional(t.Object({ id: scalar(128), url: t.Optional(scalar(2048)) }, { additionalProperties: false })),
    attribution: t.Optional(scalar(500)),
  },
  { additionalProperties: false },
);
export const SourceRecordMetadataCommandSchema = t.Object(
  {
    source: t.String({ pattern: '^[a-z][a-z0-9_-]{0,31}$' }),
    external_id: scalar(255),
    metadata: SourceRecordSchema,
    expected_metadata_revision: t.Union([t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }), t.Null()]),
  },
  { additionalProperties: false },
);
export const SourceRecordMetadataResultSchema = t.Object(
  {
    record: SourceRecordSchema,
    metadata_revision: t.Integer({ minimum: 1 }),
    effect: t.Union([t.Literal('filled'), t.Literal('corrected'), t.Literal('noEffect')]),
  },
  { additionalProperties: false },
);

export class SourceRecordMetadataInputError extends Error {}
export class SourceRecordMetadataConflictError extends Error {}

const controls = /[\u0000-\u001f\u007f-\u009f]/u;
function text(value: string): boolean {
  return value.isWellFormed() && !controls.test(value) && value.trim().length > 0;
}
function url(value: string): boolean {
  if (!text(value) || /\s/u.test(value)) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function leaves(record: SourceRecord): Record<string, string> {
  return {
    name: record.name,
    url: record.url,
    ...(record.licence ? { 'licence.id': record.licence.id } : {}),
    ...(record.licence?.url === undefined ? {} : { 'licence.url': record.licence.url }),
    ...(record.attribution === undefined ? {} : { attribution: record.attribution }),
  };
}

/** Native metadata validation does not infer registration or rights from an alias or URL. */
export function validateSourceRecordMetadata(input: unknown): asserts input is SourceRecordMetadataCommand {
  if (!Value.Check(SourceRecordMetadataCommandSchema, input)) throw new SourceRecordMetadataInputError();
  const { metadata } = input;
  if (
    !text(input.external_id) ||
    !text(metadata.name) ||
    !url(metadata.url) ||
    (metadata.attribution !== undefined && !text(metadata.attribution)) ||
    (metadata.licence !== undefined &&
      (!isSpdxLicense(metadata.licence.id) || (metadata.licence.url !== undefined && !url(metadata.licence.url))))
  )
    throw new SourceRecordMetadataInputError();
}

export const SOURCE_RECORD_METADATA = 'source_record.set_metadata';
export const SOURCE_RECORD_METADATA_CHANGED = 'com.rezics.source-record.metadata-changed.v1';

type SourceTuple = { route: number; source: string; external_id: string };

/** Read each selected record and its current physical home in one statement snapshot. */
async function metadataPoints(client: Pick<PoolClient, 'query'>, tuples: readonly SourceTuple[]) {
  return client.query<{
    home: number;
    write_state: 'active' | 'fenced' | 'moved' | null;
    moved_to: string | null;
    source: string;
    external_id: string;
    record: SourceRecord | null;
  }>({
    name: 'semantic_source_record_owned_points_v1',
    text: `WITH owned AS MATERIALIZED (
             SELECT wanted.*,p.write_state,p.moved_to
             FROM jsonb_to_recordset($1::jsonb) wanted(route integer,source text,external_id text)
             LEFT JOIN LATERAL (
               SELECT write_state,moved_to FROM core.partition WHERE partition_no=(wanted.route >> 4) LIMIT 1
             ) p ON true
           ), records AS MATERIALIZED (
             SELECT route,source,external_id,record FROM semantic.source_record
             WHERE (route::text || ':' || source || ':' || external_id) = ANY(ARRAY(
               SELECT route::text || ':' || source || ':' || external_id FROM owned WHERE write_state <> 'moved'
             ))
           )
           SELECT o.route >> 4 AS home,o.write_state,o.moved_to,o.source,o.external_id,r.record
           FROM owned o LEFT JOIN records r USING(route,source,external_id)`,
    values: [JSON.stringify(tuples)],
  });
}

/** Independent tuple-home command. Authorization is prepared afresh by runCommand before every receipt read. */
export async function writeSourceRecordMetadata(
  pool: Pool,
  options: {
    command: SourceRecordMetadataCommand;
    validated?: boolean;
    routeKey: Uint8Array;
    actor: AccountActor;
    authorization: CommandAuthorization;
    idempotencyKey: string;
    digest: Uint8Array;
    deadline: number;
    clock: () => Date;
  },
) {
  if (!options.validated) validateSourceRecordMetadata(options.command);
  const { source, external_id, metadata, expected_metadata_revision } = options.command;
  const route = importedTupleRouteOf(pool)(options.routeKey, source, external_id);
  const actor = options.actor;
  const outcome = await runCommand<{ status: 200 | 201; value: SourceRecordMetadataResult }>(
    pool,
    {
      partition: partitionOf(route),
      authorization: options.authorization,
      deadline: options.deadline,
      clock: options.clock,
      ...principalCommandIdentity(actor),
      receipt: {
        kind: SOURCE_RECORD_METADATA,
        key: options.idempotencyKey,
        digest: options.digest,
      },
    },
    async (tx, { transactionId }) => {
      const current = await writeMetadata.run(tx, {
        route,
        source,
        external_id,
        metadata,
        // Revisions are positive, so zero encodes the schema's null fill mode.
        expected_revision: expected_metadata_revision ?? 0,
        transaction_id: transactionId,
      });
      if (!current || current.conflict) throw new SourceRecordMetadataConflictError();
      const record = current.record as SourceRecord;
      const revision = current.metadata_revision as number;
      await declareAuthoredHistory(tx, SOURCE_RECORD_METADATA, current.changed ? 1 : 0);
      if (!current.changed)
        return noEffect({
          status: 200 as const,
          value: { record, metadata_revision: revision, effect: 'noEffect' as const },
        });
      return {
        value: {
          status: expected_metadata_revision === null && revision === 1 ? (201 as const) : (200 as const),
          value: {
            record,
            metadata_revision: revision,
            effect: expected_metadata_revision === null ? ('filled' as const) : ('corrected' as const),
          },
        },
        events: [{ type: SOURCE_RECORD_METADATA_CHANGED, data: { source, external_id, metadata_revision: revision } }],
      };
    },
  );
  return {
    ...outcome.value,
    component: { partition: outcome.partition, epoch: outcome.epoch, position: outcome.position },
  };
}

/** Exact already-disclosed tuples only. No claim, candidate or history discovery takes place here. */
export async function readSourceRecords(
  pool: Pool,
  routeKey: Uint8Array,
  support: readonly Source[],
  closingDeadline?: number,
): Promise<SourceRecord[]> {
  const tuples = new Map<string, { route: number; source: string; external_id: string }>();
  for (const source of support) {
    const key = JSON.stringify([source.source, source.external_id]);
    if (!tuples.has(key))
      tuples.set(key, {
        route: importedTupleRouteOf(pool)(routeKey, source.source, source.external_id),
        source: source.source,
        external_id: source.external_id,
      });
  }
  if (!tuples.size) return [];
  const selected = [...tuples.values()];
  const hydrated = new Map<string, SourceRecord>();
  await withReadTransaction(
    pool,
    async (client) => {
      for (let offset = 0; offset < selected.length; offset += 100) {
        const result = await metadataPoints(client, selected.slice(offset, offset + 100));
        for (const row of result.rows) {
          if (row.write_state === null) throw new CommandUnavailableError('deadline', row.home);
          if (row.write_state === 'moved') throw new CommandUnavailableError('moved', row.home, row.moved_to);
          if (row.record) hydrated.set(JSON.stringify([row.source, row.external_id]), row.record);
        }
      }
    },
    closingDeadline,
    { batchTransactionSetup: closingDeadline !== undefined },
  );
  const seen = new Set<string>();
  const records: SourceRecord[] = [];
  for (const key of tuples.keys()) {
    const record = hydrated.get(key);
    if (!record) continue;
    const wire = JSON.stringify(leaves(record));
    if (!seen.has(wire)) {
      seen.add(wire);
      records.push(record);
    }
  }
  return records;
}
