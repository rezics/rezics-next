import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import type { SubjectDocument } from './document.ts';
import { scopeOrderedNameKey } from './scope-ordered.ts';

type RankKey = Readonly<{
  subjectType: string;
  countKey: number;
  nameKey: string;
  securityRevision: number;
}>;

export type TypeCollectionRankEffect = Readonly<{
  subject: string;
  ownerEpoch: number;
  sourcePosition: bigint;
  rank: RankKey | null;
}>;

export type TypeCollectionRankDocument = Pick<
  SubjectDocument,
  'id' | 'type' | 'name_sort' | 'security_revision' | 'public_collection_count'
>;

type RankAction =
  | Readonly<{ op: 'index'; id: string; version: bigint; document: TypeCollectionRankDocument }>
  | Readonly<{ op: 'delete'; id: string; version: bigint }>;

/** Consume the same prepared values that the Subject writer submitted to OpenSearch. */
export function typeCollectionRankEffect(ownerEpoch: number, action: RankAction): TypeCollectionRankEffect {
  if (!Number.isSafeInteger(ownerEpoch) || ownerEpoch < 1 || ownerEpoch > 2147483647 || routeOf(action.id) === null)
    throw new RangeError('Invalid Collection rank writer identity');
  if (action.version < 1n || action.version > 9223372036854775807n)
    throw new RangeError('Invalid Collection rank Source position');
  const writer = { subject: action.id, ownerEpoch, sourcePosition: action.version };
  if (action.op === 'delete') return { ...writer, rank: null };
  const { type, name_sort: name, security_revision: securityRevision } = action.document;
  const count = action.document.public_collection_count ?? 0;
  if (
    action.document.id !== action.id ||
    Buffer.byteLength(type) < 1 ||
    Buffer.byteLength(type) > 512 ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count > 2147483647 ||
    !Number.isSafeInteger(securityRevision) ||
    securityRevision < 0
  )
    throw new RangeError('Invalid Collection rank Subject document');
  return {
    ...writer,
    rank: {
      subjectType: type,
      countKey: -count,
      nameKey: scopeOrderedNameKey(name ?? null).toString('hex'),
      securityRevision,
    },
  };
}

/** Apply already settled writer effects to an existing allocation, in the rank owner's command. */
export async function settleTypeCollectionRank(
  tx: CommandTransaction,
  allocation: Readonly<{ physicalTarget: string; incarnation: string }>,
  effects: readonly TypeCollectionRankEffect[],
): Promise<number> {
  if (currentCommand(tx).partition !== 0) throw new TypeError('Collection rank settlement must run on its owner');
  if (effects.length > 128 || new Set(effects.map(({ subject }) => subject)).size !== effects.length)
    throw new RangeError('Invalid Collection rank settlement batch');
  if (!effects.length) return 0;
  const target = [allocation.physicalTarget, allocation.incarnation] as const;
  const incoming = effects.map((effect) => ({
    subject: effect.subject,
    epoch: effect.ownerEpoch,
    position: String(effect.sourcePosition),
  }));
  const accepted = await tx.query<{ subject: string }>(
    `INSERT INTO search.type_collection_rank_settlement AS current
       (partition_no,physical_target,incarnation,subject,owner_epoch,source_position)
     SELECT 0,$1,$2,subject,epoch,position
     FROM jsonb_to_recordset($3::jsonb) AS t(subject uuid,epoch integer,position bigint)
     ORDER BY subject
     ON CONFLICT (partition_no,physical_target,incarnation,subject)
     DO UPDATE SET owner_epoch=excluded.owner_epoch,source_position=excluded.source_position
       WHERE (current.owner_epoch,current.source_position)<(excluded.owner_epoch,excluded.source_position)
     RETURNING subject::text`,
    [...target, JSON.stringify(incoming)],
  );
  if (!accepted.rows.length) return 0;
  const subjects = new Set(accepted.rows.map(({ subject }) => subject));
  const keys = [];
  const removed = [];
  for (const { subject, rank } of effects) {
    if (!subjects.has(subject)) continue;
    if (rank)
      keys.push({
        subject,
        subject_type: rank.subjectType,
        count_key: rank.countKey,
        name_key: rank.nameKey,
        security_revision: rank.securityRevision,
      });
    else removed.push(subject);
  }
  const changed = new Set<string>();
  if (removed.length) {
    const deleted = await tx.query<{ subject_type: string }>(
      `DELETE FROM search.type_collection_rank_key
       WHERE (partition_no,physical_target,incarnation)=(0,$1,$2) AND subject=ANY($3::uuid[])
       RETURNING subject_type`,
      [...target, removed],
    );
    for (const row of deleted.rows) changed.add(row.subject_type);
  }
  if (keys.length) {
    await tx.query(
      `INSERT INTO search.type_collection_rank_publication (partition_no,physical_target,incarnation,subject_type)
       SELECT 0,$1,$2,subject_type FROM unnest($3::text[]) AS types(subject_type)
       ON CONFLICT (partition_no,physical_target,incarnation,subject_type) DO NOTHING`,
      [...target, [...new Set(keys.map(({ subject_type }) => subject_type))]],
    );
    const saved = await tx.query<{ previous_type: string | null; subject_type: string }>(
      `WITH inputs AS MATERIALIZED (
         SELECT subject,subject_type,count_key,decode(name_key,'hex') AS name_key,security_revision
         FROM jsonb_to_recordset($3::jsonb) AS input(
           subject uuid,subject_type text,count_key integer,name_key text,security_revision bigint
         )
       ), previous AS MATERIALIZED (
         SELECT k.subject,k.subject_type FROM inputs i JOIN search.type_collection_rank_key k
           ON (k.partition_no,k.physical_target,k.incarnation,k.subject)=(0,$1::text,$2::text,i.subject)
       ), written AS (
         INSERT INTO search.type_collection_rank_key AS k
           (partition_no,physical_target,incarnation,subject,subject_type,count_key,name_key,security_revision)
         SELECT 0,$1,$2,subject,subject_type,count_key,name_key,security_revision FROM inputs ORDER BY subject
         ON CONFLICT (partition_no,physical_target,incarnation,subject)
         DO UPDATE SET subject_type=excluded.subject_type,count_key=excluded.count_key,
           name_key=excluded.name_key,security_revision=excluded.security_revision
         WHERE (k.subject_type,k.count_key,k.name_key,k.security_revision) IS DISTINCT FROM
           (excluded.subject_type,excluded.count_key,excluded.name_key,excluded.security_revision)
         RETURNING subject,subject_type
       )
       SELECT previous.subject_type AS previous_type,written.subject_type FROM written
       LEFT JOIN previous USING (subject)`,
      [...target, JSON.stringify(keys)],
    );
    for (const row of saved.rows) {
      changed.add(row.subject_type);
      if (row.previous_type !== null) changed.add(row.previous_type);
    }
  }
  if (changed.size) {
    await tx.query(
      `UPDATE search.type_collection_rank_publication SET revision=DEFAULT
       WHERE (partition_no,physical_target,incarnation)=(0,$1,$2) AND subject_type=ANY($3::text[])`,
      [...target, [...changed]],
    );
  }
  return accepted.rows.length;
}
