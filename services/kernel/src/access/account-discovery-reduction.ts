import type { Pool, PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { readPartitions } from '../partition/partition.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { publicFilterCreationConsumer } from '../semantic/public-filter-creation-consumer.ts';
import { CommandUnavailableError, requireAccessDeadline, throwAccessUnavailable } from './unavailable.ts';
export { publicFilterCreationConsumer } from '../semantic/public-filter-creation-consumer.ts';

export type AccountDiscoveryReductionHead = Readonly<{
  partition: number;
  epoch: number;
  revision: bigint;
  claimRevision: bigint;
}>;
export type AccountDiscoveryReductionBinding = Readonly<{
  owner: 'accounts';
  heads: readonly AccountDiscoveryReductionHead[];
}>;

/** Native heads only. The registered shared Source owns the fixed full domain,
 * original immutable capture, comparison and independent physical incarnation.
 */
export async function readAccountDiscoveryReductionBinding(
  pool: Pool,
  partitions: readonly number[],
  context: Readonly<{ deadline: number }>,
): Promise<AccountDiscoveryReductionBinding> {
  const requested = [...new Set(partitions)].sort((a, b) => a - b);
  if (requested.length === 0 || requested.length > 100)
    throw new RangeError('Account discovery reductions require 1 to 100 distinct partitions');
  for (const partition of requested) {
    if (!Number.isInteger(partition) || partition < 0 || partition > 4095)
      throw new RangeError('Account discovery partition must be an integer from 0 to 4095');
  }
  if (!Number.isFinite(context.deadline)) throw new TypeError('Account discovery requires a finite deadline');
  const deadline = Math.min(context.deadline, deadlineFor(DEFAULT_REQUEST_DEADLINE_MS));
  requireAccessDeadline(deadline);
  try {
    return await withRequestDeadline(deadline, () =>
      withReadTransaction(pool, async (client) => {
        const homes = new Map((await readPartitions(client, requested)).map((home) => [home.partitionNo, home]));
        const counters = await client.query<{ partition: number; revision: string; claimRevision: string }>(
          `SELECT partition_no AS partition, revision::text, claim_revision::text AS "claimRevision"
           FROM access.account_discovery_population WHERE partition_no = ANY($1::integer[])`,
          [requested],
        );
        const byPartition = new Map(counters.rows.map((row) => [row.partition, row]));
        const heads = requested.map((partition): AccountDiscoveryReductionHead => {
          const home = homes.get(partition);
          if (!home) throw new CommandUnavailableError('contention', partition);
          if (home.writeState !== 'active')
            throw new CommandUnavailableError(
              home.writeState === 'moved' ? 'moved' : 'fenced',
              partition,
              home.movedTo,
            );
          const counter = byPartition.get(partition);
          if (!counter || BigInt(counter.revision) <= 0n || BigInt(counter.claimRevision) <= 0n)
            throw new CommandUnavailableError('contention', partition);
          return Object.freeze({
            partition,
            epoch: home.epoch,
            revision: BigInt(counter.revision),
            claimRevision: BigInt(counter.claimRevision),
          });
        });
        requireAccessDeadline(deadline);
        return Object.freeze({ owner: 'accounts', heads: Object.freeze(heads) });
      }),
    );
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    if (code === '42P01' || code === '42703') throw new CommandUnavailableError('contention', requested[0]!);
    // Preserve moved/fenced routing information, and classify bounded read failures.
    throwAccessUnavailable(error, deadline);
    throw error;
  }
}

/** One retained original home receipt. The tuple domains deliberately stay separate. */
export type AccountDiscoveryEnrollment = AccountDiscoveryReductionHead &
  Readonly<{
    sourcePosition: bigint;
    creationPosition: bigint;
    enqueueRevision: bigint;
    keyDigest: string;
    receipt: string | null;
    complete: boolean;
  }>;

type EnrollmentInput = Readonly<{
  bootstrap: string;
  registration: Readonly<{ partition: number; id: string }>;
  readDefinition: string;
  keys: readonly string[];
  keyLimit: number;
}>;

function enrollmentKeys(keys: readonly string[]) {
  const ordered = [...new Set(keys)].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return { ordered, digest: createHash('sha256').update(JSON.stringify(ordered)).digest('hex') };
}

function enrollmentReceipt(
  input: EnrollmentInput,
  partition: number,
  epoch: number,
  positions: Readonly<{ source: string; creation: string; enqueue: string }>,
  revisions: Readonly<{ account: string | null; claim: string | null }>,
  keyDigest: string,
) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        partition,
        input.bootstrap,
        input.registration.partition,
        input.registration.id,
        input.readDefinition,
        epoch,
        positions.source,
        positions.creation,
        positions.enqueue,
        revisions.account,
        revisions.claim,
        keyDigest,
      ]),
    )
    .digest('hex');
}

type HomeEnrollmentInput = EnrollmentInput & Readonly<{ partition: number; accounts: boolean }>;

type LockedEnrollmentOwner = Readonly<{
  epoch: number;
  position: string;
  revision: string;
  claimRevision: string;
  sourcePosition: string;
}>;

/** Enrol one bounded page of the immutable compiler closure in its writer home.
 * Account writers and enrollment take population -> Source head -> enrollment.
 * No registration-home transaction is held across this operation. The original
 * baseline is sealed only after the complete key closure is enrolled. A partial
 * key frontier is never an admitted baseline; sealed receipts are immutable.
 */
export async function enrollAccountDiscoveryHome(
  pool: Pool,
  input: HomeEnrollmentInput,
  context: Readonly<{ deadline: number }>,
): Promise<AccountDiscoveryEnrollment> {
  if (!Number.isInteger(input.partition) || input.partition < 0 || input.partition > 4095)
    throw new RangeError('Enrollment requires an exact native home');
  if (!Number.isInteger(input.keyLimit) || input.keyLimit < 1 || input.keyLimit > 450)
    throw new RangeError('Enrollment requires a funded compiler-key page');
  const compiler = enrollmentKeys(input.keys);
  const creationConsumer = publicFilterCreationConsumer(input.bootstrap);
  const { withConnection, discardConnection } = await import('../database/pool.ts');
  return withRequestDeadline(context.deadline, () =>
    withConnection(pool, async (client) => {
      requireAccessDeadline(context.deadline);
      await client.query('BEGIN');
      try {
        await client.query(
          `SET LOCAL statement_timeout = '${Math.max(1, Math.floor(context.deadline - Date.now()))}ms'`,
        );
        // Materialized dependencies acquire the Core, Account and Source locks in order.
        // The pending read still takes a fresh statement snapshot after those locks are held.
        const owner = (
          await client.query<{
            epoch: number;
            position: string;
            write_state: string;
            revision: string | null;
            claim_revision: string | null;
            source_position: string | null;
          }>(
            `/* semantic.native-keyed:3:3 */
             WITH owner AS MATERIALIZED (
               SELECT partition_no,epoch,position,write_state FROM core.partition
               WHERE partition_no=$1 FOR SHARE
             ), account AS MATERIALIZED (
               SELECT partition_no,revision,claim_revision FROM access.account_discovery_population
               WHERE partition_no=(SELECT partition_no FROM owner WHERE write_state='active') FOR UPDATE
             ), source AS MATERIALIZED (
               SELECT partition_no,position FROM semantic.public_filter_privacy_head
               WHERE partition_no=(SELECT partition_no FROM account) FOR UPDATE
             )
             SELECT owner.epoch,owner.position::text,owner.write_state,
               account.revision::text,account.claim_revision::text,source.position::text AS source_position
             FROM owner LEFT JOIN account USING(partition_no) LEFT JOIN source USING(partition_no)`,
            [input.partition],
          )
        ).rows[0];
        if (!owner || owner.write_state !== 'active')
          throw new CommandUnavailableError(owner?.write_state === 'moved' ? 'moved' : 'fenced', input.partition);
        const { revision, claim_revision: claimRevision, source_position: sourcePosition } = owner;
        if (revision === null || claimRevision === null || sourcePosition === null)
          throw new CommandUnavailableError('contention', input.partition);
        return await commitLockedEnrollment(
          client,
          input,
          { epoch: owner.epoch, position: owner.position, revision, claimRevision, sourcePosition },
          compiler,
          creationConsumer,
          context.deadline,
        );
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          discardConnection(client, rollbackError as Error);
        }
        throw error;
      }
    }),
  );
}

// Both callers hold Core, Account and Source in that order. Reread the
// original and pending work under those locks before validating the pin.
async function commitLockedEnrollment(
  client: PoolClient,
  input: HomeEnrollmentInput,
  owner: LockedEnrollmentOwner,
  { ordered: keys, digest: keyDigest }: ReturnType<typeof enrollmentKeys>,
  creationConsumer: string,
  deadline: number,
): Promise<AccountDiscoveryEnrollment> {
  const { revision, claimRevision, sourcePosition } = owner;
  const { enqueue_revision: enqueueRevision, original } = (
    await client.query<{
      enqueue_revision: string;
      original: {
        owner_epoch: number;
        source_position: string;
        native_revision: string | null;
        native_claim_revision: string | null;
        key_after: string | null;
        complete: boolean;
        registration_partition: number;
        registration: string;
        read_definition: string;
        creation_position: string | null;
        native_enqueue_revision: string | null;
        key_digest: string | null;
        receipt: string | null;
        creation_consumer: string | null;
      } | null;
    }>(
      `/* semantic.native-keyed:2:2 */
             SELECT coalesce((
               SELECT enqueue_revision::text FROM semantic.public_filter_privacy_pending
               WHERE partition_no=$1 AND input_key='["domain","accounts"]'
             ),'0') AS enqueue_revision, (
               SELECT row_to_json(retained) FROM (
                 SELECT owner_epoch,source_position::text,native_revision::text,native_claim_revision::text,
                   key_after,complete,registration_partition,registration,read_definition::text,
                   creation_position::text,native_enqueue_revision::text,key_digest,receipt,creation_consumer
                 FROM semantic.public_filter_home_enrollment
                 WHERE (partition_no,bootstrap)=($1,$2) FOR UPDATE
               ) retained
             ) AS original`,
      [input.partition, input.bootstrap],
    )
  ).rows[0]!;
  if (
    original &&
    (original.owner_epoch !== owner.epoch ||
      original.registration_partition !== input.registration.partition ||
      original.registration !== input.registration.id ||
      original.read_definition !== input.readDefinition ||
      original.key_digest !== keyDigest ||
      original.creation_consumer !== creationConsumer ||
      (original.complete &&
        (original.receipt === null ||
          original.creation_position === null ||
          original.native_enqueue_revision === null)) ||
      (original.native_revision !== null) !== input.accounts)
  )
    throw new CommandUnavailableError('contention', input.partition);
  // A partial cursor names the last key of a nonempty proper prefix. Only a
  // sealed original can end at the final key (or cover an empty closure).
  const keyAfter = original?.key_after ?? null;
  let low = 0;
  if (keyAfter !== null) {
    const cursor = Buffer.from(keyAfter);
    let high = keys.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (Buffer.compare(Buffer.from(keys[middle]!), cursor) <= 0) low = middle + 1;
      else high = middle;
    }
    if (keys[low - 1] !== keyAfter) throw new CommandUnavailableError('contention', input.partition);
  }
  if (original && (original.complete !== (low === keys.length) || (!original.complete && low === 0)))
    throw new CommandUnavailableError('contention', input.partition);
  // Install the pin before admitting the original baseline, under the same
  // native writer locks. A legacy sealed row without this pin cannot be
  // repaired by installing one later: its earlier log may already be gone.
  // An inserted pin is held by this transaction. Only a retained pin needs a locking read.
  type Pin = { epoch: number | null; position: string };
  const createdPin = original?.complete
    ? undefined
    : (
        await client.query<Pin>(
          `/* semantic.native-keyed:2:2 */
             INSERT INTO core.consumer_checkpoint(partition_no,consumer)
             VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING epoch,position::text`,
          [input.partition, creationConsumer],
        )
      ).rows[0];
  const pin =
    createdPin ??
    (
      await client.query<Pin>(
        `/* semantic.native-keyed:1:1 */
             SELECT epoch,position::text FROM core.consumer_checkpoint
         WHERE (partition_no,consumer)=($1,$2) FOR SHARE`,
        [input.partition, creationConsumer],
      )
    ).rows[0];
  if (
    !pin ||
    (pin.epoch !== null && pin.epoch !== owner.epoch) ||
    BigInt(pin.position) > BigInt(original?.creation_position ?? owner.position)
  )
    throw new CommandUnavailableError('contention', input.partition);
  // Count the key edge and its enrollment FK for each admitted key. The
  // remaining turn budget covers the compiler closure and native controls.
  const admitted = keys.slice(low, low + input.keyLimit);
  const complete = low + admitted.length === keys.length;
  const receipt =
    original?.receipt ??
    (complete
      ? enrollmentReceipt(
          input,
          input.partition,
          owner.epoch,
          { source: sourcePosition, creation: owner.position, enqueue: enqueueRevision },
          { account: input.accounts ? revision : null, claim: input.accounts ? claimRevision : null },
          keyDigest,
        )
      : null);
  if (!original?.complete) {
    // The writer locks serialize enrollment for this home. Install a new
    // home with its final page state before inserting its compiler edges.
    if (!original) {
      const inserted = await client.query(
        `/* semantic.native-keyed:5:5 */
               INSERT INTO semantic.public_filter_home_enrollment
                 (partition_no,bootstrap,registration_partition,registration,read_definition,owner_epoch,
                  source_position,native_revision,native_claim_revision,key_digest,creation_consumer,
                  key_after,complete,creation_position,native_enqueue_revision,receipt)
               SELECT $1,$2,$3,$4,$5::text::uuid,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16
               WHERE $5::text::uuid::text=$5::text
               ON CONFLICT (partition_no,bootstrap) DO NOTHING`,
        [
          input.partition,
          input.bootstrap,
          input.registration.partition,
          input.registration.id,
          input.readDefinition,
          owner.epoch,
          sourcePosition,
          input.accounts ? revision : null,
          input.accounts ? claimRevision : null,
          keyDigest,
          creationConsumer,
          admitted.at(-1) ?? keyAfter,
          complete,
          complete ? owner.position : null,
          complete ? enqueueRevision : null,
          receipt,
        ],
      );
      if (inserted.rowCount !== 1) throw new CommandUnavailableError('contention', input.partition);
    }
    // Allocate under the Source lock shared with fanout window capture, then use
    // exactly that generation for each new edge, irrespective of key order.
    const generation = await client.query(
      `/* semantic.native-keyed:${1 + 2 * admitted.length}:${1 + 2 * admitted.length}:${admitted.length} */
             WITH generation AS (
               UPDATE semantic.public_filter_privacy_head SET enrollment_generation=enrollment_generation+1
               WHERE partition_no=$1 RETURNING enrollment_generation
             ), edges AS (
               INSERT INTO semantic.public_filter_individual_key_enrollment
                 (partition_no,input_key,registration_partition,registration,bootstrap,enrollment_generation)
               SELECT $1,k,$2,$3,$4,generation.enrollment_generation FROM generation CROSS JOIN unnest($5::text[]) k
               ON CONFLICT DO NOTHING
             )
             SELECT enrollment_generation FROM generation`,
      [input.partition, input.registration.partition, input.registration.id, input.bootstrap, admitted],
    );
    if (generation.rowCount !== 1) throw new CommandUnavailableError('fenced', input.partition);
    if (original) {
      const advanced = await client.query(
        `/* semantic.native-keyed:1:1 */
             UPDATE semantic.public_filter_home_enrollment SET key_after=$3,complete=$4,
             source_position=CASE WHEN $4 THEN $5::bigint ELSE source_position END,
             native_revision=CASE WHEN $4 THEN $6::bigint ELSE native_revision END,
             native_claim_revision=CASE WHEN $4 THEN $7::bigint ELSE native_claim_revision END,
             creation_position=CASE WHEN $4 THEN $8::bigint ELSE creation_position END,
             native_enqueue_revision=CASE WHEN $4 THEN $9::bigint ELSE native_enqueue_revision END,
             receipt=$10
           WHERE (partition_no,bootstrap)=($1,$2) AND NOT complete`,
        [
          input.partition,
          input.bootstrap,
          admitted.at(-1) ?? keyAfter,
          complete,
          sourcePosition,
          input.accounts ? revision : null,
          input.accounts ? claimRevision : null,
          owner.position,
          enqueueRevision,
          receipt,
        ],
      );
      if (advanced.rowCount !== 1) throw new CommandUnavailableError('contention', input.partition);
    }
  }
  requireAccessDeadline(deadline);
  await client.query('COMMIT');
  return Object.freeze({
    partition: input.partition,
    epoch: owner.epoch,
    revision: BigInt(original?.complete ? (original.native_revision ?? revision) : revision),
    claimRevision: BigInt(original?.complete ? (original.native_claim_revision ?? claimRevision) : claimRevision),
    sourcePosition: BigInt(original?.complete ? original.source_position : sourcePosition),
    creationPosition: BigInt(original?.complete ? original.creation_position! : owner.position),
    enqueueRevision: BigInt(original?.complete ? original.native_enqueue_revision! : enqueueRevision),
    keyDigest,
    receipt,
    complete: original?.complete || complete,
  });
}

export const accountDiscoveryEnrollmentGroupSize = 16;
export const accountDiscoveryEnrollmentProbeInputs = 8;

type EnrollmentGroup = EnrollmentInput & Readonly<{ partitions: readonly number[]; accounts?: boolean }>;
type EnrollmentPrefix = readonly AccountDiscoveryEnrollment[] | null;
type StagedHome = Readonly<{ staged: AccountDiscoveryEnrollment }>;

/** Ordinary registration can stop at the first blocked home. If that is
 * the head, finish its retained key work separately from receiver adoption.
 */
export function enrollNewAccountDiscoveryHomes(
  pool: Pool,
  input: EnrollmentGroup & { accounts: false },
  context: Readonly<{ deadline: number }>,
  mode: 'registration-prefix',
): Promise<EnrollmentPrefix | StagedHome>;
/** The default group stays all-or-none, including on a retained pin. */
export function enrollNewAccountDiscoveryHomes(
  pool: Pool,
  input: EnrollmentGroup,
  context: Readonly<{ deadline: number }>,
): Promise<EnrollmentPrefix>;
export async function enrollNewAccountDiscoveryHomes(
  pool: Pool,
  input: EnrollmentGroup,
  context: Readonly<{ deadline: number }>,
  mode?: 'registration-prefix',
): Promise<EnrollmentPrefix | StagedHome> {
  const accounts = input.accounts ?? true;
  const prefix = mode === 'registration-prefix' && !accounts;
  const partitions = [...input.partitions];
  if (
    partitions.length < 1 ||
    partitions.length > accountDiscoveryEnrollmentGroupSize ||
    partitions.some(
      (home, index) =>
        !Number.isInteger(home) || home < 0 || home > 4095 || (index > 0 && home !== partitions[index - 1]! + 1),
    )
  )
    throw new RangeError('Enrollment requires a bounded contiguous native home group');
  const compiler = enrollmentKeys(input.keys);
  const { ordered: keys, digest: keyDigest } = compiler;
  if (
    !Number.isInteger(input.keyLimit) ||
    input.keyLimit < 1 ||
    input.keyLimit > 450 ||
    keys.length > input.keyLimit ||
    partitions.length * (15 + 2 * keys.length) > 1000
  )
    throw new RangeError('Enrollment requires funded complete compiler-key pages');
  const creationConsumer = publicFilterCreationConsumer(input.bootstrap);
  const { withConnection, discardConnection } = await import('../database/pool.ts');
  return withRequestDeadline(context.deadline, () =>
    withConnection(pool, async (client) => {
      requireAccessDeadline(context.deadline);
      await client.query('BEGIN');
      try {
        await client.query(
          `SET LOCAL statement_timeout = '${Math.max(1, Math.floor(context.deadline - Date.now()))}ms'`,
        );
        const offered = partitions.length;
        // Keep the same Core -> Account -> Source lock order as each native
        // writer. Each lock class acquires homes in ascending partition order.
        const owners = await client.query<{
          partition: number;
          epoch: number;
          creation: string;
          account: string | null;
          claim: string | null;
          source: string | null;
          state: string;
        }>(
          `/* semantic.native-keyed:${3 * offered}:${3 * offered} */
           WITH owner AS MATERIALIZED (
             SELECT partition_no,epoch,position,write_state FROM core.partition
             WHERE partition_no=ANY($1::integer[]) ORDER BY partition_no FOR SHARE
           ), account AS MATERIALIZED (
             SELECT a.partition_no,a.revision,a.claim_revision
             FROM access.account_discovery_population a JOIN owner USING(partition_no)
             WHERE a.partition_no=ANY($1::integer[]) AND owner.write_state='active'
             ORDER BY a.partition_no FOR UPDATE OF a
           ), source AS MATERIALIZED (
             SELECT s.partition_no,s.position FROM semantic.public_filter_privacy_head s JOIN account USING(partition_no)
             WHERE s.partition_no=ANY($1::integer[]) ORDER BY s.partition_no FOR UPDATE OF s
           )
           SELECT owner.partition_no AS partition,owner.epoch,owner.position::text AS creation,
             owner.write_state AS state,account.revision::text AS account,account.claim_revision::text AS claim,
             source.position::text AS source
           FROM owner LEFT JOIN account USING(partition_no) LEFT JOIN source USING(partition_no)
           ORDER BY owner.partition_no`,
          [partitions],
        );
        const blocked = partitions.findIndex((partition, index) => {
          const owner = owners.rows[index];
          return (
            owner?.partition !== partition ||
            owner.state !== 'active' ||
            owner.account === null ||
            owner.claim === null ||
            owner.source === null
          );
        });
        if (blocked === 0 || (!prefix && blocked >= 0) || owners.rows.length > offered) {
          await client.query('ROLLBACK');
          return null;
        }
        const active = blocked < 0 ? partitions : partitions.slice(0, blocked);
        // Take a fresh snapshot after locking the writers. Limit the pin INSERT
        // itself to the free prefix, so a later retained home cannot leave stray pins.
        const carries = await client.query<{
          partition: number;
          enqueue: string;
          pinned: boolean;
          retained: boolean;
          complete: boolean | null;
        }>(
          `/* semantic.native-keyed:${5 * active.length}:${5 * active.length}:${active.length} */
           WITH carries AS MATERIALIZED (
             SELECT h.partition,coalesce(p.enqueue_revision::text,'0') AS enqueue,
               (e.bootstrap IS NOT NULL OR c.consumer IS NOT NULL) AS retained,e.complete
             FROM unnest($1::integer[]) h(partition)
             LEFT JOIN LATERAL (
               SELECT enqueue_revision FROM semantic.public_filter_privacy_pending
               WHERE (partition_no,input_key)=(h.partition,'["domain","accounts"]') LIMIT 1
             ) p ON true
             LEFT JOIN LATERAL (
               SELECT bootstrap,complete FROM semantic.public_filter_home_enrollment
               WHERE (partition_no,bootstrap)=(h.partition,$2) LIMIT 1
             ) e ON true
             LEFT JOIN LATERAL (
               SELECT consumer FROM core.consumer_checkpoint
               WHERE (partition_no,consumer)=(h.partition,$3) LIMIT 1
             ) c ON true
           ), pins AS (
             INSERT INTO core.consumer_checkpoint(partition_no,consumer)
             SELECT partition,$3 FROM carries
             WHERE partition < coalesce((
               SELECT min(CASE WHEN $4::boolean THEN partition ELSE 0 END) FROM carries WHERE retained
             ),4096)
             ORDER BY partition ON CONFLICT DO NOTHING RETURNING partition_no
           )
           SELECT c.partition,c.enqueue,c.retained,c.complete,p.partition_no IS NOT NULL AS pinned
           FROM carries c LEFT JOIN pins p ON p.partition_no=c.partition ORDER BY c.partition`,
          [active, input.bootstrap, creationConsumer, prefix],
        );
        const retained = carries.rows.findIndex((row) => row.retained);
        const count = retained < 0 ? active.length : prefix ? retained : 0;
        if (
          carries.rows.length !== active.length ||
          carries.rows.some((row, index) => {
            const expectedPin = index < count;
            return row.partition !== active[index] || row.pinned !== expectedPin;
          })
        ) {
          await client.query('ROLLBACK');
          return null;
        }
        if (count === 0) {
          if (prefix && !carries.rows[0]!.complete) {
            const head = owners.rows[0]!;
            const staged = await commitLockedEnrollment(
              client,
              { ...input, partition: head.partition, accounts: false },
              {
                epoch: head.epoch,
                position: head.creation,
                revision: head.account!,
                claimRevision: head.claim!,
                sourcePosition: head.source!,
              },
              compiler,
              creationConsumer,
              context.deadline,
            );
            return { staged };
          }
          await client.query('ROLLBACK');
          return null;
        }
        const rows = owners.rows
          .slice(0, count)
          .map(({ partition, epoch, creation, account, claim, source }, index) => {
            const enqueue = carries.rows[index]!.enqueue;
            const receipt = enrollmentReceipt(
              input,
              partition,
              epoch,
              { source: source!, creation, enqueue },
              { account: accounts ? account : null, claim: accounts ? claim : null },
              keyDigest,
            );
            return { partition, epoch, creation, account: account!, claim: claim!, source: source!, enqueue, receipt };
          });
        const enrollmentInputs = count * (6 + 2 * keys.length);
        // The held Source heads allocate one distinct generation per home. A missing
        // receipt rolls back every allocation, pin and membership in the group.
        const enrolled = await client.query(
          `/* semantic.native-keyed:${enrollmentInputs}:${enrollmentInputs}:${count * (2 + keys.length)} */
           WITH generation AS (
             UPDATE semantic.public_filter_privacy_head SET enrollment_generation=enrollment_generation+1
             WHERE partition_no=ANY($11::integer[]) RETURNING partition_no,enrollment_generation
           ), enrollment AS (
             INSERT INTO semantic.public_filter_home_enrollment
               (partition_no,bootstrap,registration_partition,registration,read_definition,owner_epoch,
                source_position,native_revision,native_claim_revision,key_digest,creation_consumer,
                key_after,complete,creation_position,native_enqueue_revision,receipt,key_generation)
             SELECT h.partition,$2,$3,$4,$5::text::uuid,h.epoch,h.source,
               CASE WHEN $9::boolean THEN h.account END,CASE WHEN $9::boolean THEN h.claim END,$6,$7,$8,
               true,h.creation,h.enqueue,h.receipt,g.enrollment_generation
             FROM jsonb_to_recordset($1::jsonb)
               h(partition integer,epoch integer,source bigint,account bigint,claim bigint,
                 creation bigint,enqueue bigint,receipt text)
             JOIN generation g ON g.partition_no=h.partition
             WHERE $5::text::uuid::text=$5::text
             ON CONFLICT (partition_no,bootstrap) DO NOTHING RETURNING partition_no,key_generation
           ), marks AS (
             INSERT INTO semantic.public_filter_enrollment_word AS w(partition_no,input_key,generation_block,members)
             SELECT partition_no,k,key_generation/64,set_bit(0::bit(64),(key_generation%64)::int,1)
             FROM enrollment CROSS JOIN unnest($10::text[]) k
             ON CONFLICT (partition_no,input_key,generation_block)
               DO UPDATE SET members=w.members | EXCLUDED.members
           )
           SELECT partition_no FROM enrollment`,
          [
            JSON.stringify(rows),
            input.bootstrap,
            input.registration.partition,
            input.registration.id,
            input.readDefinition,
            keyDigest,
            creationConsumer,
            keys.at(-1) ?? null,
            accounts,
            keys,
            active.slice(0, count),
          ],
        );
        if (enrolled.rowCount !== count) throw new CommandUnavailableError('contention', partitions[0]!);
        requireAccessDeadline(context.deadline);
        await client.query('COMMIT');
        return rows.map(({ partition, epoch, account, claim, source, creation, enqueue, receipt }) =>
          Object.freeze({
            partition,
            epoch,
            revision: BigInt(account),
            claimRevision: BigInt(claim),
            sourcePosition: BigInt(source),
            creationPosition: BigInt(creation),
            enqueueRevision: BigInt(enqueue),
            keyDigest,
            receipt,
            complete: true,
          }),
        );
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          discardConnection(client, rollbackError as Error);
        }
        throw error;
      }
    }),
  );
}
