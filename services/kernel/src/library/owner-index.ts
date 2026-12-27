import type { PoolClient } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { settleContinueCandidates, stepOwnerChronology } from './owner-index-continue.ts';
import { hasLiveOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { routeOf } from '../route/route.ts';
import { decodeLibraryProfilePin } from './profile-pin.ts';
import type { LibraryProfilePin } from './profile.ts';
import type { CanonicalRawKey } from './canonical-source-store.ts';
import nativeFacts from './collection-source-native-facts.sql';
import labelOriginals from './owner-index-native-label-originals.sql';
import identityLabelOriginals from './identity-native-label-originals.sql';
import { newestEntryState, type EntryStateCandidate } from './entry-clear-state.ts';

type Client = Pick<PoolClient, 'query'>;
export type OwnerNativeFactDriver = 'entry' | 'label' | 'session' | 'copy';

/** Independent native ranges for retained canonical preparation, including state Sources.
 * These are actual fact keys, never positive Source witnesses. The maintenance caller reserves work before
 * dispatch and checks its actual owner/source fence and captured scoped observation before publication.
 * Unlike a state Source's entry range, exhausting ALL four drivers closes independent original support.
 */
export async function readOwnerNativeFactPage(
  client: Client,
  accountId: string,
  driver: OwnerNativeFactDriver,
  after: CanonicalRawKey | null,
  limit: number,
  projectLabelAssignments = false,
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Owner fact limit must be 1..100');
  if (!['entry', 'label', 'session', 'copy'].includes(driver)) throw new TypeError('Invalid owner fact driver');
  if (after && (after.driver !== driver || routeOf(after.storedSubjectId) === null || routeOf(after.factId) === null))
    throw new TypeError('Invalid owner fact continuation');
  const input = {
    route: key(accountId)[0],
    account_id: accountId,
    driver,
    after_subject: after?.storedSubjectId ?? null,
    after_fact: after?.factId ?? null,
    limit,
  };
  // The native assignment PK includes legacy/unreserved and retained excluded originals too. Its label
  // key is structural coverage only; the filter later reads current full-key label truth independently.
  const factKey = ({
    storedSubjectId,
    factId,
  }: {
    storedSubjectId: string | null;
    factId: string | null;
  }): CanonicalRawKey => {
    if (storedSubjectId === null || factId === null || routeOf(storedSubjectId) === null || routeOf(factId) === null)
      throw new TypeError('Invalid native owner fact key');
    return { driver, storedSubjectId, factId };
  };
  const facts: { key: CanonicalRawKey; assignment?: { id: string | null; deleted: boolean } }[] =
    driver === 'label' && projectLabelAssignments
      ? (await nativeSourceQuery(client, identityLabelOriginals, input, 'compiled')).map((row) => ({
          key: factKey(row),
          assignment: { id: row.assignmentId, deleted: row.deleted === true },
        }))
      : (
          await (driver === 'label'
            ? nativeSourceQuery(client, labelOriginals, input, 'compiled')
            : nativeSourceQuery(client, nativeFacts, input, 'compiled'))
        ).map((row) => ({ key: factKey(row) }));
  return { rows: facts, after: facts.at(-1)?.key ?? after, exhausted: facts.length < limit };
}
export type OwnerIndexPhase = 'entry' | 'session' | 'copy' | 'label' | 'ready';
export type OwnerIndexFrontier = Readonly<{ phase: OwnerIndexPhase; subject: string | null; fact: string | null }>;
type Control = { phase: OwnerIndexPhase; subject: string | null; fact: string | null };
type Scope = { subject: string; fact: string; pin: unknown };
const phases = ['entry', 'session', 'copy', 'label', 'ready'] as const;
const sources = {
  entry: ['library.entry', 'subject_id', 'library_profile_pin'],
  session: ['library.progress_session', 'session_id', 'library_profile_pin'],
  copy: ['library.copy', 'copy_id', 'library_profile_pin'],
  label: ['library.label_assignment', 'label_id', "'{}'::jsonb"],
} as const;
function key(accountId: string): [number, string] {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid owner index account');
  return [route, accountId];
}

/** Independent native sources which can contribute a member to Everything. */
export async function readOwnerFactPresence(client: Client, accountId: string) {
  const { rows } = await client.query<{
    entry: boolean;
    personal: boolean;
    session: boolean;
    copy: boolean;
    label: boolean;
  }>(
    `SELECT
    EXISTS(SELECT 1 FROM library.entry WHERE route=$1 AND account_id=$2) AS entry,
    (EXISTS(SELECT 1 FROM library.entry_personal_fact WHERE route=$1 AND account_id=$2
      AND (note IS NOT NULL OR priority IS NOT NULL))
      OR EXISTS(SELECT 1 FROM library.entry_source_observation WHERE route=$1 AND account_id=$2)) AS personal,
    EXISTS(SELECT 1 FROM library.progress_session WHERE route=$1 AND account_id=$2 AND state <> 'retired') AS session,
    EXISTS(SELECT 1 FROM library.copy WHERE route=$1 AND account_id=$2 AND deletion_id IS NULL) AS copy,
    EXISTS(SELECT 1 FROM library.label_assignment WHERE route=$1 AND account_id=$2 AND deleted_at IS NULL) AS label`,
    key(accountId),
  );
  return rows[0]!;
}

/** The physical assignment can outlive its parent. Only the settled directory can exclude every such label.
 * All native family probes and the directory checks run on the caller's same owner snapshot.
 */
export async function isOwnerEverythingEmpty(client: Client, accountId: string) {
  const presence = await readOwnerFactPresence(client, accountId);
  if (presence.entry || presence.personal || presence.copy || presence.session) return false;
  if (!presence.label) return true;
  const { rows } = await client.query(
    `SELECT 1 FROM library.owner_index_control c
     WHERE c.route=$1 AND c.account_id=$2 AND c.phase='ready' AND c.personal_coverage_ready
       AND NOT EXISTS (SELECT 1 FROM library.owner_index_label_repair WHERE route=$1 AND account_id=$2)
       AND NOT EXISTS (SELECT 1 FROM library.owner_member_support WHERE route=$1 AND account_id=$2)`,
    key(accountId),
  );
  return rows.length === 1;
}

/** Pure native reads: absent control is unbuilt, never an empty/ready owner. */
export async function readOwnerIndexFrontier(client: Client, accountId: string): Promise<OwnerIndexFrontier | null> {
  const { rows } = await client.query<Control>(
    `SELECT phase, after_subject AS subject, after_fact AS fact
    FROM library.owner_index_control WHERE route=$1 AND account_id=$2`,
    key(accountId),
  );
  return rows[0] ?? null;
}

export type OwnerIndexWorkFrontier = Readonly<{
  phase: OwnerIndexPhase | 'personal' | 'label-repair' | 'continue';
  subject: string | null;
  fact: string | null;
}>;

/** Resume a persisted sweep at its home boundary or after its exact last owner. */
export async function nextOwnerIndexAccount(
  client: Client,
  cursor: { partition: number; route: number | null; account: string | null },
) {
  const atBoundary = cursor.route === null;
  const { rows } = await client.query<{ route: number; account: string }>(
    `SELECT route,account_id AS account FROM library.fact_source_head
     WHERE ${atBoundary ? 'route >= $1' : '(route,account_id) > ($1,$2::uuid)'}
     ORDER BY route,account_id LIMIT 1`,
    atBoundary ? [cursor.partition * 16] : [cursor.route, cursor.account],
  );
  return rows[0];
}

/** Older owner directories need one additional pass even if their family bootstrap already completed. */
export async function readOwnerIndexWorkFrontier(
  client: Client,
  accountId: string,
): Promise<OwnerIndexWorkFrontier | null> {
  const { rows } = await client.query<OwnerIndexWorkFrontier>(
    `SELECT CASE WHEN repair.label_id IS NOT NULL THEN 'label-repair'
            WHEN phase='ready' AND NOT personal_coverage_ready THEN 'personal'
            WHEN pending.subject_id IS NOT NULL THEN 'continue' ELSE phase END AS phase,
       CASE WHEN repair.label_id IS NOT NULL THEN repair.after_subject
            WHEN pending.subject_id IS NOT NULL THEN pending.subject_id
            WHEN phase='ready' THEN personal_coverage_after ELSE control.after_subject END AS subject,
       CASE WHEN repair.label_id IS NOT NULL THEN repair.label_id
            WHEN phase='ready' THEN personal_coverage_after ELSE after_fact END AS fact
     FROM library.owner_index_control control LEFT JOIN LATERAL (
       SELECT label_id,after_subject FROM library.owner_index_label_repair
       WHERE route=control.route AND account_id=control.account_id ORDER BY label_id LIMIT 1
     ) repair ON true LEFT JOIN LATERAL (
       SELECT subject_id FROM library.owner_member_index i
       WHERE control.phase='ready' AND control.personal_coverage_ready
         AND i.route=control.route AND i.account_id=control.account_id AND i.continue_candidate IS NULL
         AND NOT EXISTS (SELECT 1 FROM library.owner_index_pin p WHERE p.route=control.route
           AND p.account_id=control.account_id AND (NOT p.meaning_ready OR p.continue_roles IS NULL))
       ORDER BY subject_id LIMIT 1
     ) pending ON true WHERE control.route=$1 AND control.account_id=$2`,
    key(accountId),
  );
  return rows[0] ?? null;
}

/** At most 100 examined native facts. The caller supplies the real fenced Core operational transaction. */
export async function stepOwnerIndex(tx: OperationalTransaction, accountId: string): Promise<OwnerIndexWorkFrontier> {
  if (!hasLiveOperationalTransaction(tx)) throw new TypeError('Owner index needs a live operational transaction');
  const args = key(accountId);
  await tx.query(
    `INSERT INTO library.fact_source_head(route,account_id,generation) VALUES($1,$2,1)
    ON CONFLICT DO NOTHING`,
    args,
  );
  await tx.query('SELECT 1 FROM library.fact_source_head WHERE route=$1 AND account_id=$2 FOR UPDATE', args);
  await tx.query(
    'INSERT INTO library.owner_index_control(route,account_id,personal_coverage_ready) VALUES($1,$2,true) ON CONFLICT DO NOTHING',
    args,
  );
  const current = (await readOwnerIndexWorkFrontier(tx, accountId))!;
  if (current.phase === 'continue') {
    await settleContinueCandidates(tx, accountId);
    return (await readOwnerIndexWorkFrontier(tx, accountId))!;
  }
  if (current.phase === 'personal') {
    // The same locked fact head serializes this page with behind-frontier annotation and observation writes.
    const { rows } = await tx.query<{ subject_id: string }>(
      `SELECT subject_id FROM library.entry_personal_fact WHERE route=$1 AND account_id=$2
       AND subject_id>=COALESCE($3::uuid,'00000000-0000-0000-0000-000000000000'::uuid)
       AND subject_id IS DISTINCT FROM $3::uuid ORDER BY subject_id LIMIT 100`,
      [...args, current.subject],
    );
    for (const row of rows)
      await tx.query("SELECT library.refresh_owner_member_scope($1,$2,$3,'entry','{}'::jsonb)", [
        ...args,
        row.subject_id,
      ]);
    const after = rows.length === 100 ? rows[99]!.subject_id : null;
    await tx.query(
      'UPDATE library.owner_index_control SET personal_coverage_ready=$3,personal_coverage_after=$4 WHERE route=$1 AND account_id=$2',
      [...args, after === null, after],
    );
    return { phase: after === null ? 'ready' : 'personal', subject: after, fact: after };
  }
  // Parent transitions invalidate the source head immediately. Indexed child repair catches up in raw100 steps.
  if (current.phase === 'label-repair') {
    const {
      rows: [repair],
    } = await tx.query<{ label: string; after: string | null }>(
      `SELECT label_id AS label,after_subject AS after FROM library.owner_index_label_repair
       WHERE route=$1 AND account_id=$2 AND label_id=$3 FOR UPDATE`,
      [...args, current.fact],
    );
    if (!repair) return (await readOwnerIndexWorkFrontier(tx, accountId))!;
    const children = (
      await tx.query<{ subject: string }>(
        `SELECT subject_id AS subject
      FROM library.label_assignment WHERE route=$1 AND account_id=$2 AND label_id=$3
      AND ($4::uuid IS NULL OR subject_id>$4) ORDER BY subject_id LIMIT 100`,
        [...args, repair.label, repair.after],
      )
    ).rows;
    for (const child of children)
      await tx.query("SELECT library.refresh_owner_member_scope($1,$2,$3,'label','{}'::jsonb)", [
        ...args,
        child.subject,
      ]);
    if (children.length === 100)
      await tx.query(
        `UPDATE library.owner_index_label_repair SET after_subject=$4
      WHERE route=$1 AND account_id=$2 AND label_id=$3`,
        [...args, repair.label, children.at(-1)!.subject],
      );
    else
      await tx.query(
        `DELETE FROM library.owner_index_label_repair
      WHERE route=$1 AND account_id=$2 AND label_id=$3`,
        [...args, repair.label],
      );
    return (await readOwnerIndexWorkFrontier(tx, accountId))!;
  }
  if (current.phase === 'ready') {
    await stepOwnerChronology(tx, accountId);
    return current;
  }
  const [table, id, pin] = sources[current.phase];
  // Personal annotations and reviewed source observations are owner facts in the existing entry family.
  const rows =
    current.phase === 'entry'
      ? (
          await tx.query<Scope>(
            `SELECT subject AS "subject",fact AS "fact",pin AS "pin" FROM (
          (SELECT e.subject_id AS subject,e.subject_id AS fact,e.library_profile_pin AS pin
           FROM library.entry e WHERE e.route=$1 AND e.account_id=$2
             AND ($3::uuid IS NULL OR (e.subject_id,e.subject_id)>($3,$4::uuid))
           ORDER BY e.subject_id,e.subject_id LIMIT 100)
          UNION ALL
          (SELECT c.subject_id AS subject,c.subject_id AS fact,'{}'::jsonb AS pin
           FROM library.entry_clear c WHERE c.route=$1 AND c.account_id=$2
             AND ($3::uuid IS NULL OR (c.subject_id,c.subject_id)>($3,$4::uuid))
             AND NOT EXISTS (SELECT 1 FROM library.entry e
               WHERE e.route=c.route AND e.account_id=c.account_id AND e.subject_id=c.subject_id)
           ORDER BY c.subject_id,c.subject_id LIMIT 100)
          UNION ALL
          (SELECT p.subject_id AS subject,p.fact_id AS fact,'{}'::jsonb AS pin
           FROM library.entry_personal_fact p WHERE p.route=$1 AND p.account_id=$2
             AND ($3::uuid IS NULL OR (p.subject_id,p.fact_id)>($3,$4::uuid))
             AND (p.note IS NOT NULL OR p.priority IS NOT NULL OR EXISTS(
               SELECT 1 FROM library.entry_source_observation o WHERE o.route=p.route AND o.account_id=p.account_id
                 AND o.subject_id=p.subject_id))
           ORDER BY p.subject_id,p.fact_id LIMIT 100)
        ) facts ORDER BY subject,fact LIMIT 100`,
            [...args, current.subject, current.fact],
          )
        ).rows
      : (
          await tx.query<Scope>(
            `SELECT subject_id AS subject, ${id} AS fact, ${pin} AS pin FROM ${table}
        WHERE route=$1 AND account_id=$2${current.phase === 'session' ? " AND state <> 'retired'" : ''} AND ($3::uuid IS NULL OR (subject_id,${id})>($3,$4::uuid))
        ORDER BY subject_id,${id} LIMIT 100`,
            [...args, current.subject, current.fact],
          )
        ).rows;
  for (const row of rows)
    await tx.query('SELECT library.refresh_owner_member_scope($1,$2,$3,$4,$5::jsonb)', [
      ...args,
      row.subject,
      current.phase,
      JSON.stringify(row.pin),
    ]);
  const last = rows.at(-1);
  const next =
    rows.length === 100 && last
      ? { phase: current.phase, subject: last.subject, fact: last.fact }
      : { phase: phases[phases.indexOf(current.phase) + 1]!, subject: null, fact: null };
  await tx.query(
    `UPDATE library.owner_index_control SET phase=$3,after_subject=$4,after_fact=$5
    WHERE route=$1 AND account_id=$2`,
    [...args, next.phase, next.subject, next.fact],
  );
  return next.phase === 'ready' ? (await readOwnerIndexWorkFrontier(tx, accountId))! : next;
}

/** One structural ORIGINAL seek; this is not canonical membership, disclosure or a useful public page. */
export async function readOwnerOriginalPrefix(client: Client, accountId: string, after: string | null, limit: number) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Owner prefix limit must be 1..100');
  const { rows } = await client.query<{ subjectId: string }>(
    `SELECT subject_id AS "subjectId"
    FROM library.owner_member_index WHERE route=$1 AND account_id=$2
    AND ($3::uuid IS NULL OR subject_id>$3) ORDER BY subject_id LIMIT $4`,
    [...key(accountId), after, limit],
  );
  return rows.map((row) => row.subjectId);
}

const ownerEntryTruthColumns = (
  pinProjection: string,
) => `e.state, e.owner_write_seq::text AS sequence, ${pinProjection} AS pin,
    c.owner_write_seq::text AS "clearSequence"`;
const ownerEntryTruthTables = `FROM (VALUES(1)) anchor(n)
    LEFT JOIN library.entry e ON e.route=$1 AND e.account_id=$2 AND e.subject_id=$3
    LEFT JOIN library.entry_clear c ON c.route=$1 AND c.account_id=$2 AND c.subject_id=$3`;
const boundedOwnerPin = 'CASE WHEN octet_length(e.library_profile_pin::text)<=8192 THEN e.library_profile_pin END';
const ownerOriginalTruthSQL = (
  pinProjection: string,
) => `SELECT (EXISTS(SELECT 1 FROM library.entry WHERE route=$1 AND account_id=$2 AND subject_id=$3) OR
      EXISTS(SELECT 1 FROM library.entry_personal_fact p WHERE p.route=$1 AND p.account_id=$2 AND p.subject_id=$3
        AND (p.note IS NOT NULL OR p.priority IS NOT NULL OR EXISTS(SELECT 1 FROM library.entry_source_observation o
          WHERE o.route=p.route AND o.account_id=p.account_id AND o.subject_id=p.subject_id)))) AS entry,
    EXISTS(SELECT 1 FROM (
      SELECT x.label_id FROM library.label_assignment x WHERE x.route=$1 AND x.account_id=$2 AND x.subject_id=$3
        AND x.deleted_at IS NULL AND x.slot_no IS NOT NULL AND x.assignment_id IS NOT NULL
      -- The reserved-slot range and unique index admit at most 32 candidates, including dormant parents.
      ORDER BY x.label_id LIMIT 32
    ) x WHERE EXISTS(SELECT 1 FROM library.personal_label l
      WHERE l.route=$1 AND l.account_id=$2 AND l.label_id=x.label_id AND l.deleted_at IS NULL)) AS label,
    EXISTS(SELECT 1 FROM library.label_assignment x WHERE x.route=$1 AND x.account_id=$2 AND x.subject_id=$3
      AND x.deleted_at IS NULL AND (x.slot_no IS NULL OR x.assignment_id IS NULL)) AS "labelUnready",
    EXISTS(SELECT 1 FROM library.progress_session WHERE route=$1 AND account_id=$2 AND subject_id=$3 AND state <> 'retired') AS session,
    EXISTS(SELECT 1 FROM library.copy WHERE route=$1 AND account_id=$2 AND subject_id=$3 AND deletion_id IS NULL) AS copy,
    ${ownerEntryTruthColumns(pinProjection)}
    ${ownerEntryTruthTables}`;

const OWNER_ORIGINAL_TRUTH_SQL = ownerOriginalTruthSQL('e.library_profile_pin');
/** Private verification requires a wire-bounded pin. A larger live pin remains unproven. */
export const BOUNDED_OWNER_ORIGINAL_TRUTH_SQL = ownerOriginalTruthSQL(boundedOwnerPin);
export const BOUNDED_OWNER_ENTRY_WINNER_SQL = `SELECT ${ownerEntryTruthColumns(boundedOwnerPin)}
    ${ownerEntryTruthTables}`;

type OwnerEntryTruthRow = {
  state: string | null;
  sequence: string | null;
  clearSequence: string | null;
  pin: unknown;
};

function ownerEntryTruth(original: string, row: OwnerEntryTruthRow) {
  const clear: { clear?: { sequence: bigint } } =
    row.clearSequence == null ? {} : { clear: { sequence: BigInt(row.clearSequence) } };
  return {
    original,
    ...clear,
    state:
      row.state === null
        ? null
        : {
            id: row.state,
            sequence: row.sequence === null ? null : BigInt(row.sequence),
            pin: row.pin === null ? null : decodeLibraryProfilePin(row.pin),
          },
  };
}

/** The independent foreign RAW replay already proves the other families. The winner pass reads
 * the actual Entry, pin and ordered clear from their owning tables. */
export async function readOwnerEntryWinnerTruth(client: Client, accountId: string, original: string) {
  const { rows } = await client.query<OwnerEntryTruthRow>(BOUNDED_OWNER_ENTRY_WINNER_SQL, [
    ...key(accountId),
    original,
  ]);
  return ownerEntryTruth(original, rows[0]!);
}

/** Native independent supports. Label parent liveness is checked even if directory cleanup is delayed. */
export async function readOwnerOriginalTruth(
  client: Client,
  accountId: string,
  original: string,
  options?: { readonly boundedPin: true },
) {
  const { rows } = await client.query<
    OwnerEntryTruthRow & { entry: boolean; label: boolean; labelUnready: boolean; session: boolean; copy: boolean }
  >(options?.boundedPin ? BOUNDED_OWNER_ORIGINAL_TRUTH_SQL : OWNER_ORIGINAL_TRUTH_SQL, [...key(accountId), original]);
  const row = rows[0]!;
  const { state, ...identity } = ownerEntryTruth(original, row);
  return {
    ...identity,
    presence: row.entry || row.label || row.session || row.copy || (row.labelUnready ? null : false),
    families: {
      entry: row.entry,
      label: row.label || (row.labelUnready ? null : false),
      session: row.session,
      copy: row.copy,
    },
    state,
  };
}
export type OwnerOriginalTruth = Awaited<ReturnType<typeof readOwnerOriginalTruth>>;

/** Clear is reduction evidence, independent of presence. Preserve every original live conflict. */
export function currentOwnerState(originals: readonly ReturnType<typeof ownerEntryTruth>[]):
  | { status: 'unready'; reason: 'unsequenced' | 'unpinned' }
  | {
      status: 'complete';
      state: { original: string; id: string; sequence: bigint; pin: LibraryProfilePin } | null;
      clear?: { original: string; sequence: bigint };
    } {
  const candidates: (EntryStateCandidate & { pin: LibraryProfilePin | null })[] = [];
  for (const original of originals) {
    if (original.state) {
      const state = original.state;
      if (state.sequence === null) return { status: 'unready', reason: 'unsequenced' };
      candidates.push({ subjectId: original.original, state: state.id, ownerWriteSeq: state.sequence, pin: state.pin });
    }
    if (original.clear)
      candidates.push({ subjectId: original.original, state: null, ownerWriteSeq: original.clear.sequence, pin: null });
  }
  const winner = newestEntryState(candidates);
  if (winner === 'not_proven') return { status: 'unready', reason: 'unsequenced' };
  if (winner === null) return { status: 'complete', state: null };
  if (winner.state === null)
    return { status: 'complete', state: null, clear: { original: winner.subjectId, sequence: winner.ownerWriteSeq! } };
  if (winner.pin === null) return { status: 'unready', reason: 'unpinned' };
  return {
    status: 'complete',
    state: { original: winner.subjectId, id: winner.state, sequence: winner.ownerWriteSeq!, pin: winner.pin! },
  };
}
