/** Released-home native mapping work. The only argument is an admitted native job locator. */
import type { Pool } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import {
  currentCommand,
  noEffect,
  registerCommandCallback,
  runCommand,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import { withReadTransaction } from './read.ts';
import { identityGenerationCapacitySql } from './identity-generation-reclaim.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { IDENTITY_EPOCH_PROGRESS } from './events.ts';
import { recordIdentityEpochNativeCommit } from './identity-adapters/native-commit.ts';
import { identityEpochStore, admittedAccountMappingSource } from './identity-adapters/index.ts';
import { identityJobPartition } from './identity-adapters/identity-epoch-contract.ts';
import { identityEpochChangeTerminal, serializeIdentityValue as json } from './identity-core/index.ts';
import { IdentityEpochStoreError } from './contract/identity-errors.ts';
import type {
  IdentityAdmissionInput,
  IdentityChange,
  IdentityEpochStep,
  IdentityFrontier,
  IdentityIntent,
  IdentityJobRef,
  IdentityNativeReceipt,
  IdentityStepProgress,
  NativeStepWork,
} from './identity-epoch-contract.ts';
import sourceEffect from './identity-epoch-mapping-source.sql';
import advanceHead from './identity-epoch-mapping-advance-head.sql';
import inboundEffect from './identity-epoch-mapping-inbound.sql';
import outboundEffect from './identity-epoch-mapping-outbound.sql';
import removeInboundEffect from './identity-epoch-mapping-remove-inbound.sql';
import {
  beginIdentityMappingPointWithdrawal,
  completeIdentityMappingPointWithdrawal,
} from './identity-mapping-point-withdrawal.ts';
import { bindForeignMappingPointCustody } from './identity-mapping-point-custody.ts';
import { identityErasureRoles, bindSemanticProducerRoles, type SemanticCopyRole } from './erasure-producer.ts';
import { invalidateSubjectPage } from './subject-page-publication-native.ts';
import {
  enqueueSubjectPageRepair,
  retainSubjectPageContinuation,
  type PublicationOrigin,
} from './subject-page-publication-store.ts';

const NIL = '00000000-0000-0000-0000-000000000000';
type Input = {
  terminal: string;
  generation: string;
  control_partition: number;
  owner_epoch: number;
  original_count: string;
  basis_version: string;
};
type Output = { terminal: string; generation: string; home: number; count: number };
type Change = IdentityChange & { sourceGeneration: string; pageOrigin?: PublicationOrigin };
type Phase =
  | 'input'
  | 'source'
  | 'links'
  | 'link-add'
  | 'link-remove'
  | 'outbound'
  | 'restore'
  | 'restore-target'
  | 'restore-outbound'
  | 'outbound-remove'
  | 'mapping'
  | 'member-remove'
  | 'member-add'
  | 'output'
  | 'headers'
  | 'complete';
type Head = {
  unit: number;
  frontier: IdentityFrontier;
  change: Change | null;
  payload: Record<string, unknown> | null;
  outputs: Output[];
};
type Saved = {
  scope_digest: string;
  remainder_terminal: string | null;
  intent: IdentityIntent;
  state: string;
  receipt: IdentityAdmissionInput['receipt'];
  inputs: Input[];
  head: Head | null;
  roles: SemanticCopyRole[];
};
type Plan = {
  home: number;
  action: Phase;
  frontier: IdentityFrontier;
  change: Change | null;
  payload: Record<string, unknown> | null;
  outputs: Output[];
};
type Work = { -readonly [K in keyof NativeStepWork]: NativeStepWork[K] };
type MappingPoint = { original: string; destination: string; previous: string; withdrawingSource: boolean };
type RetainedPoint = {
  kind: 'fence' | 'gate';
  job_id: string;
  job_epoch: string;
  transaction_id: string;
  creator_xid: string;
  native_epoch: number;
  native_position: string;
  unit: number;
  scope_digest: string;
};
type PublishedPoints = Partial<Record<RetainedPoint['kind'], RetainedPoint>>;
type MappingSourceFrame = {
  decision: string | null;
  targets: Set<string>;
  unit: number;
  planDigest: string;
  foreignUnregistered: boolean;
};
const mappingSourceFrames = new WeakMap<CommandTransaction, MappingSourceFrame>();
const unavailable = (detail = 'Native mapping source, admission or receipt custody is unavailable') =>
  new IdentityEpochStoreError('identity_epoch_unavailable', detail);
const stale = () =>
  new IdentityEpochStoreError('identity_effect_stale', 'Native mapping work no longer matches its admitted basis');
const hash = (value: unknown) => createHash('sha256').update(json(value)).digest('hex');
function routed(id: string) {
  const route = routeOf(id);
  if (route === null) throw stale();
  return route;
}
const homeOf = (id: string) => partitionOf(routed(id));
const wake = (job: IdentityJobRef, home: number) => ({
  type: IDENTITY_EPOCH_PROGRESS,
  data: { partition: home, generation: job.epoch.toString() },
});
function next(head: Head, phase: Phase, keys: (string | number | null)[] = []): IdentityFrontier {
  const frontier = { after: [head.frontier.after[0] ?? null, phase, ...keys], segment: head.unit + 1 };
  if (frontier.after.length > 8 || Buffer.byteLength(json(frontier)) > 2048)
    throw new TypeError('Identity frontier exceeds its native bound');
  return frontier;
}
function native(row: Record<string, unknown>): IdentityNativeReceipt {
  return {
    partition: Number(row.partition_no),
    epoch: Number(row.native_epoch),
    position: BigInt(String(row.native_position)),
    transactionId: String(row.transaction_id),
  };
}
function consumeRaw(measured: Work, count: number) {
  measured.rows += count;
  if (measured.rows > 100) throw unavailable('Shared raw mapping allowance exhausted, including retried reads');
}
async function query(tx: CommandTransaction, measured: Work, sql: string, values: unknown[] = []) {
  measured.statements++;
  measured.bytes += Buffer.byteLength(json(values));
  const result = await tx.query(sql, values);
  measured.points += result.rowCount ?? 0;
  measured.bytes += Buffer.byteLength(json(result.rows));
  return result;
}
async function load(pool: Pool, job: IdentityJobRef, measured: Work): Promise<Saved> {
  const saved = await withReadTransaction(pool, async (tx) => {
    const home = identityJobPartition(job);
    const owner = await readPartition(tx, home);
    if (!owner || owner.writeState !== 'active') throw unavailable();
    const row = (
      await query(
        tx,
        measured,
        `SELECT j.* FROM semantic.identity_epoch_job j
      JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(j.partition_no,j.recorded_transaction_id) AND n.purpose='admission'
      WHERE j.partition_no=$1 AND j.job_id=$2 AND j.epoch=$3 AND n.epoch=$4 AND n.position<=$5`,
        [home, job.jobId, job.epoch.toString(), owner.epoch, owner.position.toString()],
      )
    ).rows[0];
    if (!row || !['pending', 'published'].includes(row.state))
      throw unavailable('Mapping requires actual admitted native job custody');
    const inputs = (
      await query(
        tx,
        measured,
        `SELECT * FROM semantic.identity_epoch_input WHERE partition_no=$1 AND job_id=$2 ORDER BY terminal LIMIT 2`,
        [home, job.jobId],
      )
    ).rows as Input[];
    if (!inputs.length) throw unavailable();
    const head = (
      await query(
        tx,
        measured,
        `SELECT * FROM semantic.identity_epoch_mapping_head WHERE partition_no=$1 AND job_id=$2`,
        [home, job.jobId],
      )
    ).rows[0] as Head | undefined;
    return { ...row, inputs, head: head ?? null };
  });
  // This read completes before any receiving-home transaction is opened.
  const roles = await identityErasureRoles(pool, job.jobId);
  measured.statements++;
  measured.points += roles.length;
  measured.bytes += Buffer.byteLength(json(roles));
  return { ...saved, roles };
}
async function readUnit(
  pool: Pool,
  job: IdentityJobRef,
  home: number,
  unit: number,
  digest: string,
  measured: Work,
  point: MappingPoint | null = null,
) {
  return withReadTransaction(pool, async (tx) => {
    const owner = await readPartition(tx, home);
    if (!owner || owner.writeState !== 'active') throw unavailable();
    const row = (
      await query(
        tx,
        measured,
        `SELECT e.*,c.epoch native_epoch,c.position native_position,p.result FROM semantic.identity_epoch_mapping_effect e
      JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id)=(e.partition_no,e.transaction_id) AND c.purpose='mapping' AND c.xmin=e.xmin
      LEFT JOIN semantic.identity_epoch_mapping_payload p ON (p.partition_no,p.job_id,p.unit)=(e.partition_no,e.job_id,e.unit)
      WHERE e.partition_no=$1 AND e.job_id=$2 AND e.unit=$3 AND e.job_epoch=$4 AND e.plan_digest=$5 AND c.epoch=$6 AND c.position<=$7`,
        [home, job.jobId, unit, job.epoch.toString(), digest, owner.epoch, owner.position.toString()],
      )
    ).rows[0];
    const retained = !row && point ? await retainedMappingPoints(tx, job, point, measured) : [];
    return { effect: row ?? null, retained };
  });
}
/** Read the current head and its released receipt in one snapshot after the command settles. */
async function readProgress(
  pool: Pool,
  job: IdentityJobRef,
  measured: Work,
): Promise<{ unit: number; progress: IdentityStepProgress }> {
  return withReadTransaction(pool, async (tx) => {
    const home = identityJobPartition(job);
    const row = (
      await query(
        tx,
        measured,
        `SELECT h.unit,s.partition_no,s.transaction_id,s.native_epoch,s.native_position,s.frontier,s.state,s.work
      FROM semantic.identity_epoch_mapping_head h
      JOIN semantic.identity_epoch_job j USING (partition_no,job_id)
      JOIN semantic.identity_epoch_native_commit a ON (a.partition_no,a.transaction_id)=(j.partition_no,j.recorded_transaction_id)
        AND a.purpose='admission'
      JOIN semantic.identity_epoch_step s ON (s.partition_no,s.transaction_id,s.job_id,s.job_epoch,s.scope_digest)=
        (h.partition_no,h.transaction_id,j.job_id,j.epoch,j.scope_digest)
      JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id,c.epoch,c.position)=(s.partition_no,s.transaction_id,s.native_epoch,s.native_position) AND c.xmin=s.xmin AND c.purpose='mapping'
      JOIN core.partition p ON p.partition_no=c.partition_no AND p.epoch=c.epoch AND p.position>=c.position
        AND p.epoch=a.epoch AND p.position>=a.position AND p.write_state='active'
      WHERE h.partition_no=$1 AND h.job_id=$2 AND j.epoch=$3 AND j.state IN ('pending','published')
        AND s.step='mapping' AND s.version=1
        AND EXISTS (SELECT 1 FROM semantic.identity_epoch_input i WHERE (i.partition_no,i.job_id)=(h.partition_no,h.job_id))`,
        [home, job.jobId, job.epoch.toString()],
      )
    ).rows[0];
    if (!row) throw unavailable();
    return {
      unit: row.unit as number,
      progress: {
        job,
        frontier: row.frontier,
        state: row.state,
        work: row.work,
        receipt: { job, step: 'mapping', version: 1, native: native(row) },
      },
    };
  });
}

/** Resolve no more than two raw immutable keys, including overlap/lookahead. No current-group scan. */
async function plan(pool: Pool, job: IdentityJobRef, saved: Saved, head: Head, measured: Work): Promise<Plan> {
  const phase = head.frontier.after[1] as Phase;
  const keys = head.frontier.after.slice(2);
  const change = head.change;
  const base = {
    home: identityJobPartition(job),
    action: phase,
    frontier: next(head, phase),
    change,
    payload: head.payload,
    outputs: head.outputs,
  };
  if (phase === 'input') {
    const candidates: Array<IdentityChange & { source_partition: number; source_generation: string }> = [];
    for (const input of saved.inputs) {
      const rows = await withReadTransaction(pool, async (tx) => {
        const owner = await readPartition(tx, input.control_partition);
        if (!owner || owner.writeState !== 'active' || owner.epoch !== input.owner_epoch) throw unavailable();
        const group = (
          await query(
            tx,
            measured,
            `SELECT generation,version,pending_job,pending_epoch FROM semantic.identity_epoch_group WHERE partition_no=$1 AND terminal=$2`,
            [input.control_partition, input.terminal],
          )
        ).rows[0];
        if (
          !group ||
          group.generation !== input.generation ||
          BigInt(group.version) !== BigInt(input.basis_version) ||
          group.pending_job !== job.jobId ||
          BigInt(group.pending_epoch) !== job.epoch
        )
          throw stale();
        return (
          await query(
            tx,
            measured,
            `SELECT original::text,terminal::text,source_partition,source_generation::text FROM semantic.identity_epoch_original WHERE partition_no=$1 AND generation=$2 AND terminal=$3 AND present AND original>coalesce($4::uuid,'${NIL}'::uuid) ORDER BY original LIMIT 1`,
            [input.control_partition, input.generation, input.terminal, head.frontier.after[0]],
          )
        ).rows;
      });
      consumeRaw(measured, rows.length);
      for (const row of rows)
        candidates.push({
          original: row.original,
          previousTerminal: row.terminal,
          terminal: identityEpochChangeTerminal(saved.intent, saved.remainder_terminal, row.original, row.terminal),
          source_partition: row.source_partition,
          source_generation: row.source_generation,
        });
    }
    candidates.sort((a, b) => (a.original < b.original ? -1 : a.original > b.original ? 1 : 0));
    let candidate = candidates[0];
    const detached = saved.intent.kind !== 'merge' && saved.remainder_terminal !== null ? saved.intent.original : null;
    // Withdraw alias copies from the old terminal before moving its own remaining links.
    // This skips one immutable key once; it does not retain or rescan a group vector.
    if (candidate && candidate.original === detached)
      return {
        ...base,
        action: 'input',
        frontier: { after: [candidate.original, 'input'], segment: head.unit + 1 },
        change: null,
        payload: null,
      };
    if (!candidate && detached !== null) {
      const input = saved.inputs.find((row) => row.terminal === detached)!;
      const row = await withReadTransaction(pool, async (tx) => {
        const owner = await readPartition(tx, input.control_partition);
        if (!owner || owner.writeState !== 'active' || owner.epoch !== input.owner_epoch) throw unavailable();
        return (
          await query(
            tx,
            measured,
            `SELECT original::text,terminal::text,source_partition,source_generation::text
            FROM semantic.identity_epoch_original WHERE partition_no=$1 AND generation=$2 AND original=$3 AND present`,
            [input.control_partition, input.generation, detached],
          )
        ).rows[0];
      });
      consumeRaw(measured, row ? 1 : 0);
      if (!row) throw stale();
      candidate = {
        original: row.original,
        previousTerminal: row.terminal,
        terminal: identityEpochChangeTerminal(saved.intent, saved.remainder_terminal, row.original, row.terminal),
        source_partition: row.source_partition,
        source_generation: row.source_generation,
      };
    }
    if (!candidate)
      return { ...base, action: 'input', frontier: next(head, 'headers', [0]), change: null, payload: null };
    if (candidates[1]?.original === candidate.original && candidates[1].previousTerminal !== candidate.previousTerminal)
      throw stale();
    const { original, previousTerminal, terminal } = candidate;
    return {
      ...base,
      action: 'input',
      frontier: { after: [original, 'source'], segment: head.unit + 1 },
      change: { original, previousTerminal, terminal, sourceGeneration: candidate.source_generation },
      payload: null,
    };
  }
  if (phase === 'headers') {
    const index = Number(keys[0] ?? 0);
    const headers = headerTargets(saved, head);
    if (index === headers.length)
      return { ...base, frontier: next(head, 'complete'), action: 'complete', payload: null };
    return { ...base, home: headers[index]!.home, payload: { index }, frontier: next(head, 'headers', [index + 1]) };
  }
  if (!change) throw stale();
  if (phase === 'source')
    return {
      ...base,
      home: homeOf(change.original),
      frontier: next(head, change.previousTerminal === change.terminal ? 'output' : 'links'),
    };
  if (phase === 'link-remove') return { ...base, home: homeOf(change.previousTerminal) };
  if (phase === 'restore-target') return { ...base, home: homeOf(String(head.payload!.target)) };
  if (phase === 'mapping')
    return {
      ...base,
      home: homeOf(change.original),
      frontier: next(
        head,
        saved.intent.kind !== 'merge' && saved.remainder_terminal !== null && change.original === saved.intent.original
          ? 'headers'
          : 'input',
        saved.intent.kind !== 'merge' && saved.remainder_terminal !== null && change.original === saved.intent.original
          ? [0]
          : [],
      ),
      change: null,
      payload: null,
    };
  if (phase === 'links' || phase === 'outbound' || phase === 'restore' || phase === 'restore-outbound')
    return { ...base, home: homeOf(change.original) };
  if (phase === 'link-add') return { ...base, home: homeOf(change.terminal), frontier: next(head, 'links', keys) };
  if (phase === 'outbound-remove')
    return { ...base, home: homeOf(String(head.payload!.target)), frontier: next(head, 'outbound', keys) };
  if (phase === 'member-remove')
    return { ...base, home: homeOf(change.previousTerminal), frontier: next(head, 'member-add') };
  if (phase === 'member-add') return { ...base, home: homeOf(change.terminal), frontier: next(head, 'output') };
  if (phase === 'output') {
    const output = head.outputs.find((o) => o.terminal === change.terminal);
    if (!output) throw unavailable('Missing admitted output generation');
    return { ...base, home: output.home, frontier: next(head, 'mapping') };
  }
  throw stale();
}

function mappingPoint(head: Head, action: Phase): MappingPoint | null {
  const change = head.change;
  if (!change) return null;
  const { original, previousTerminal, terminal } = change;
  let destination: string;
  switch (action) {
    case 'input':
    case 'headers':
    case 'output':
    case 'complete':
      return null;
    case 'link-remove':
    case 'member-remove':
      destination = previousTerminal;
      break;
    case 'link-add':
    case 'member-add':
      destination = terminal;
      break;
    case 'outbound-remove':
    case 'restore-target':
      destination = String(head.payload!.target);
      break;
    default:
      return { original, destination: original, previous: previousTerminal, withdrawingSource: action === 'source' };
  }
  return { original, destination, previous: destination, withdrawingSource: false };
}

async function retainedMappingPoints(tx: CommandTransaction, job: IdentityJobRef, point: MappingPoint, measured: Work) {
  const route = routed(point.destination);
  const home = partitionOf(route);
  const retained = (
    await query(
      tx,
      measured,
      `WITH points AS (
          SELECT 'fence' kind,f.job_id,f.job_epoch,f.transaction_id,f.xmin
          FROM semantic.identity_epoch_mapping_fence f WHERE (f.route,f.destination)=($1,$2)
          UNION ALL
          SELECT 'gate',g.pending_job,g.pending_epoch,g.recorded_transaction_id,g.xmin
          FROM semantic.identity_epoch_home_gate g WHERE (g.route,g.destination,g.original)=($1,$2,$3)
        )
        SELECT a.kind,a.job_id,a.job_epoch,a.transaction_id,a.xmin::text creator_xid,
          e.unit,e.scope_digest,n.epoch native_epoch,n.position native_position
        FROM points a JOIN semantic.identity_epoch_mapping_effect e
          ON e.partition_no=$4 AND e.transaction_id=a.transaction_id
          AND e.job_id=a.job_id AND e.job_epoch=a.job_epoch AND e.xmin=a.xmin
        JOIN semantic.identity_epoch_native_commit n
          ON (n.partition_no,n.transaction_id)=(e.partition_no,e.transaction_id)
          AND n.xmin=e.xmin AND n.purpose='mapping'
        JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
          AND p.write_state='active' AND p.position>=n.position
        WHERE (a.job_id,a.job_epoch)<>($5,$6)
        LIMIT 3`,
      [route, point.destination, point.original, home, job.jobId, job.epoch.toString()],
    )
  ).rows as RetainedPoint[];
  if (new Set(retained.map((row) => row.kind)).size !== retained.length) throw stale();
  return retained;
}

async function publishedMappingPoints(
  pool: Pool,
  home: number,
  retained: RetainedPoint[],
  measured: Work,
): Promise<PublishedPoints> {
  const published: PublishedPoints = {};
  for (const row of retained) {
    const control = identityJobPartition({ jobId: row.job_id, epoch: BigInt(row.job_epoch) });
    const released = await withReadTransaction(pool, async (tx) =>
      query(
        tx,
        measured,
        `SELECT 1 FROM semantic.identity_epoch_job j
        JOIN semantic.identity_epoch_native_commit a
          ON (a.partition_no,a.transaction_id)=(j.partition_no,j.recorded_transaction_id) AND a.purpose='admission'
        JOIN core.partition p ON p.partition_no=a.partition_no AND p.epoch=a.epoch
          AND p.write_state='active' AND p.position>=a.position
        JOIN semantic.identity_epoch_effect_receipt r
          ON (r.partition_no,r.job_id,r.step,r.effect_key)=(j.partition_no,j.job_id,'mapping',$5)
        WHERE j.partition_no=$1 AND j.job_id=$2 AND j.epoch=$3 AND j.scope_digest=$4 AND j.state='published'
          AND (r.native_partition,r.native_epoch,r.native_position,r.native_transaction_id)=($6,$7,$8,$9)`,
        [
          control,
          row.job_id,
          row.job_epoch,
          row.scope_digest,
          String(row.unit),
          home,
          row.native_epoch,
          row.native_position,
          row.transaction_id,
        ],
      ),
    );
    if (released.rowCount === 1) published[row.kind] = row;
  }
  return published;
}

/** Only an actual released native record can advance the control frontier. */
export const stepIdentityEpochMapping: IdentityEpochStep = async (pool, job) => {
  const measured: Work = { rows: 0, points: 0, statements: 0, bytes: 0, engineRequests: 0 };
  const saved = await load(pool, job, measured);
  if (saved.head) await cleanCustodiedPayload(pool, job, saved.head.unit, measured, saved.roles);
  if (saved.head?.frontier.after[1] === 'complete') return (await readProgress(pool, job, measured)).progress;
  if (saved.state !== 'pending') throw stale();
  // Accounts admission has its own actual source-intent authority. Ordinary authority cannot substitute for it.
  if (saved.receipt.kind === 'account-agent.verify' || saved.receipt.kind === 'account-agent.unverify')
    await admittedAccountMappingSource(pool, saved.receipt, saved.intent);
  else if (saved.receipt.kind !== 'subject.merge') throw stale();
  const intent = saved.intent;
  if (
    intent.kind !== 'merge' &&
    saved.remainder_terminal === null &&
    saved.inputs.some((input) => input.terminal === intent.original && BigInt(input.original_count) > 1n)
  )
    throw unavailable('Terminal detachment lacks an immutable admitted remainder terminal');
  if (saved.intent.kind === 'unmerge') {
    const undo = await withReadTransaction(pool, (tx) =>
      identityEpochStore().readJob(tx, saved.intent.kind === 'unmerge' ? saved.intent.undoJob : job),
    );
    if (
      !undo ||
      undo.state !== 'published' ||
      undo.mapping?.state !== 'complete' ||
      !undo.participants['search-canonical-index'] ||
      !undo.participants['library-private-follow-counts']
    )
      throw unavailable('Unmerge requires its actually published undo job and fixed participant custody');
    if (undo.intent.kind === 'unmerge') throw stale();
  }
  if (!saved.head) {
    let type: string | undefined;
    if (saved.receipt.kind === 'subject.merge') {
      for (const input of saved.inputs) {
        const row = await withReadTransaction(
          pool,
          async (tx) =>
            (
              await query(
                tx,
                measured,
                `SELECT s.type,s.visibility,
        EXISTS(SELECT 1 FROM semantic.account_agent_subject a WHERE a.route=s.route AND a.subject_id=s.subject_id) linked
        FROM semantic.subject s WHERE s.route=$1 AND s.subject_id=$2`,
                [routed(input.terminal), input.terminal],
              )
            ).rows[0],
        );
        if (!row || row.visibility !== 'visible' || row.linked || (type !== undefined && type !== row.type))
          throw unavailable('Native ordinary merge eligibility changed');
        type = row.type;
      }
    }
    const outputs: Output[] = [];
    if (saved.intent.kind === 'merge') {
      const target = saved.inputs.find((i) => saved.intent.kind === 'merge' && i.terminal === saved.intent.survivor);
      if (!target) throw stale();
      outputs.push({
        terminal: saved.intent.survivor,
        home: target.control_partition,
        generation: randomUUID(),
        count: 0,
      });
    } else {
      for (const input of saved.inputs) {
        const terminal = input.terminal === saved.intent.original ? saved.remainder_terminal : input.terminal;
        if (terminal !== null)
          outputs.push({ terminal, home: input.control_partition, generation: randomUUID(), count: 0 });
      }
      const original = saved.intent.original;
      const source = await identityEpochStore().readMapping(pool, original);
      if (source.state !== 'pending' || source.job.jobId !== job.jobId || source.job.epoch !== job.epoch)
        throw unavailable();
      const destination = saved.intent.kind === 'unmerge' ? original : saved.intent.terminal;
      if (!outputs.some((o) => o.terminal === destination))
        outputs.push({
          terminal: destination,
          home: saved.inputs[0]!.control_partition,
          generation: randomUUID(),
          count: 0,
        });
      // The immutable input containing the original is resolved during its output unit; counts are incremented there.
      for (const output of outputs) output.count = 0;
    }
    if (outputs.length > 2 || outputs.some((o) => o.count > 4096)) throw stale();
    const initialized = await runCommand(
      pool,
      { partition: identityJobPartition(job), deadline: Date.now() + 5000 },
      async (tx, { transactionId }) => {
        const locked = await lock(tx, job, saved, measured);
        if (locked) return noEffect(null);
        bindSemanticProducerRoles(tx, saved.roles);
        await admitGroupEffect(tx, job, saved, identityJobPartition(job), measured);
        await query(
          tx,
          measured,
          `INSERT INTO semantic.identity_epoch_mapping_head
           (partition_no,job_id,unit,frontier,outputs,transaction_id,follow_enrolled_through)
           VALUES($1,$2,0,$3,$4,$5,0)`,
          [
            identityJobPartition(job),
            job.jobId,
            json({ after: [null, 'input'], segment: 0 }),
            json(outputs),
            transactionId,
          ],
        );
        await saveStep(tx, job, saved.scope_digest, { after: [null, 'input'], segment: 0 }, measured);
        return { value: null, events: [wake(job, identityJobPartition(job))] };
      },
    );
    if (initialized.replayed) throw stale();
    return (await readProgress(pool, job, measured)).progress;
  }
  const head = saved.head;
  const proposed = await plan(pool, job, saved, head, measured);
  // Only the locked job home can bind the current decision to a Source plan.
  // The Source checks the same bytes against the local effect before acting.
  const decision =
    proposed.action === 'source'
      ? json({
          job: job.jobId,
          epoch: job.epoch.toString(),
          scope: saved.scope_digest,
          unit: head.unit + 1,
          plan: hash(proposed),
          original: head.change?.original,
          previous: head.change?.previousTerminal,
          destination: head.change?.terminal,
          receipt: saved.receipt,
          intent: saved.intent,
        })
      : null;
  const digest =
    decision === null
      ? hash([job, saved.scope_digest, head.unit, proposed])
      : createHash('sha256').update(decision).digest('hex');
  const controlHome = identityJobPartition(job);
  // The pending intent commits before any other home is visited. Competing deliveries use the same unit/hash.
  const intended = await runCommand(pool, { partition: controlHome, deadline: Date.now() + 5000 }, async (tx) => {
    const current = await lock(tx, job, saved, measured);
    if (!current || current.unit !== head.unit) return noEffect(false);
    const key = String(head.unit + 1);
    const previous = (
      await query(
        tx,
        measured,
        `SELECT plan_digest FROM semantic.identity_epoch_mapping_plan WHERE partition_no=$1 AND job_id=$2 AND unit=$3`,
        [controlHome, job.jobId, head.unit + 1],
      )
    ).rows[0];
    if (previous) {
      if (previous.plan_digest !== digest) throw stale();
      return noEffect(true);
    }
    bindSemanticProducerRoles(tx, mergedRoles(saved.roles, head.payload?.roles));
    const follow = proposed.action === 'mapping' ? current.change : null;
    if (proposed.action === 'mapping' && (!follow || hash(follow) !== hash(head.change))) throw stale();
    await query(
      tx,
      measured,
      `INSERT INTO semantic.identity_epoch_mapping_plan
      (partition_no,job_id,unit,plan_digest,home,follow_classified,follow_original,follow_previous_terminal,follow_terminal)
      VALUES($1,$2,$3,$4,$5,true,$6,$7,$8)`,
      [
        controlHome,
        job.jobId,
        head.unit + 1,
        digest,
        proposed.home,
        follow?.original ?? null,
        follow?.previousTerminal ?? null,
        follow?.terminal ?? null,
      ],
    );
    await query(
      tx,
      measured,
      `INSERT INTO semantic.identity_epoch_effect_receipt(partition_no,job_id,step,effect_key,kind) VALUES($1,$2,'mapping',$3,$4)`,
      [
        controlHome,
        job.jobId,
        key,
        proposed.action.includes('remove') ? 'remove' : proposed.action === 'source' ? 'pending-fence' : 'add',
      ],
    );
    return { value: true, events: [wake(job, controlHome)] };
  });
  if (!intended.value) {
    return (await readProgress(pool, job, measured)).progress;
  }
  const point = mappingPoint(head, proposed.action);
  if (point && homeOf(point.destination) !== proposed.home) throw stale();
  const previous = await readUnit(pool, job, proposed.home, head.unit + 1, digest, measured, point);
  let local = previous.effect;
  let foreignUnregistered = false;
  if (!local && (proposed.action === 'source' || proposed.action === 'mapping')) {
    if (!head.change) throw stale();
    foreignUnregistered = await bindForeignMappingPointCustody(
      pool,
      measured,
      {
        job,
        scopeDigest: saved.scope_digest,
        original: head.change.original,
        previousTerminal: head.change.previousTerminal,
        inputs: saved.inputs.map((input) => ({
          terminal: input.terminal,
          generation: input.generation,
          basisVersion: input.basis_version,
          controlPartition: input.control_partition,
          ownerEpoch: input.owner_epoch,
        })),
      },
      mergedRoles(saved.roles, head.payload?.roles),
    );
  }
  if (!local) {
    const published = await publishedMappingPoints(pool, proposed.home, previous.retained, measured);
    await runCommand(pool, { partition: proposed.home, deadline: Date.now() + 5000 }, async (tx, { transactionId }) => {
      const existing = (
        await query(
          tx,
          measured,
          `SELECT plan_digest FROM semantic.identity_epoch_mapping_effect WHERE partition_no=$1 AND job_id=$2 AND unit=$3 FOR UPDATE`,
          [proposed.home, job.jobId, head.unit + 1],
        )
      ).rows[0];
      if (existing) {
        if (existing.plan_digest !== digest) throw stale();
        return noEffect(null);
      }
      bindSemanticProducerRoles(tx, mergedRoles(saved.roles, head.payload?.roles));
      await query(
        tx,
        measured,
        `INSERT INTO semantic.identity_epoch_mapping_effect(partition_no,job_id,unit,job_epoch,scope_digest,plan_digest,transaction_id) VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [proposed.home, job.jobId, head.unit + 1, job.epoch.toString(), saved.scope_digest, digest, transactionId],
      );
      const sources = new Set<string>();
      mappingSourceFrames.set(tx, {
        decision,
        targets: sources,
        unit: head.unit + 1,
        planDigest: digest,
        foreignUnregistered,
      });
      let result: Plan;
      const events: CommandEvent[] = [wake(job, proposed.home)];
      try {
        result = await apply(tx, job, saved, head, proposed, point, published, measured, transactionId, events);
      } finally {
        mappingSourceFrames.delete(tx);
      }
      await query(
        tx,
        measured,
        `INSERT INTO semantic.identity_epoch_mapping_payload(partition_no,job_id,unit,result) VALUES($1,$2,$3,$4)`,
        [proposed.home, job.jobId, head.unit + 1, json(result)],
      );
      recordIdentityEpochNativeCommit(tx, 'mapping');
      if (sources.size) {
        // FIFO callbacks capture the final Source after its writes and the real
        // native commit row, before the command's receipt and outbox are written.
        registerCommandCallback(tx, async (frameTransactionId) => {
          if (frameTransactionId !== transactionId || currentCommand(tx).partition !== proposed.home) throw stale();
          const sourceOriginal = proposed.action === 'source' ? (head.change?.original ?? null) : null;
          const captured = await query(
            tx,
            measured,
            `SELECT semantic.capture_identity_epoch_source_image($1,$2,$3,$4,$5,$6,$7::uuid,$8::text) AS digest`,
            [
              proposed.home,
              job.jobId,
              job.epoch.toString(),
              head.unit + 1,
              saved.scope_digest,
              transactionId,
              sourceOriginal,
              proposed.action === 'source' ? 'source' : null,
            ],
          );
          const image = captured.rows[0]?.digest;
          if (captured.rowCount !== 1 || !Buffer.isBuffer(image) || image.length !== 32)
            throw unavailable('Native mapping Source image lacks exact same-frame custody');
        });
      }
      return { value: null, events };
    });
    local = (await readUnit(pool, job, proposed.home, head.unit + 1, digest, measured)).effect;
  }
  if (!local || local.scope_digest !== saved.scope_digest) throw unavailable();
  const payload = local.result as Plan | null;
  if (!payload) {
    const latest = await readProgress(pool, job, measured);
    if (latest.unit > head.unit) return latest.progress;
    throw unavailable();
  }
  await runCommand(pool, { partition: controlHome, deadline: Date.now() + 5000 }, async (tx, { transactionId }) => {
    const current = await lock(tx, job, saved, measured);
    if (!current || current.unit !== head.unit) return noEffect(null);
    bindSemanticProducerRoles(tx, mergedRoles(saved.roles, payload.payload?.roles));
    const recorded = await query(
      tx,
      measured,
      `UPDATE semantic.identity_epoch_effect_receipt SET native_partition=$4,native_epoch=$5,native_position=$6,native_transaction_id=$7 WHERE partition_no=$1 AND job_id=$2 AND step='mapping' AND effect_key=$3 AND native_transaction_id IS NULL RETURNING effect_key`,
      [
        controlHome,
        job.jobId,
        String(head.unit + 1),
        proposed.home,
        local.native_epoch,
        local.native_position,
        local.transaction_id,
      ],
    );
    if (recorded.rowCount !== 1) throw stale();
    const advanced = await query(tx, measured, advanceHead.sql, [
      controlHome,
      job.jobId,
      head.unit + 1,
      json(payload.frontier),
      json(payload.change),
      json(payload.payload),
      json(payload.outputs),
      transactionId,
    ]);
    if (advanced.rowCount !== 1) throw stale();
    await saveStep(tx, job, saved.scope_digest, payload.frontier, measured);
    return { value: null, events: [wake(job, controlHome)] };
  });
  const current = await readProgress(pool, job, measured);
  if (current.progress.state === 'complete') {
    await cleanCustodiedPayload(pool, job, current.unit, measured, saved.roles);
    return (await readProgress(pool, job, measured)).progress;
  }
  return current.progress;
};

async function lock(tx: CommandTransaction, job: IdentityJobRef, saved: Saved, measured: Work): Promise<Head | null> {
  if (currentCommand(tx).basis !== null || currentCommand(tx).partition !== identityJobPartition(job)) throw stale();
  const row = (
    await query(
      tx,
      measured,
      `SELECT state FROM semantic.identity_epoch_job WHERE partition_no=$1 AND job_id=$2 AND epoch=$3
       AND scope_digest=$4 AND receipt=$5::jsonb AND intent=$6::jsonb FOR UPDATE`,
      [
        identityJobPartition(job),
        job.jobId,
        job.epoch.toString(),
        saved.scope_digest,
        json(saved.receipt),
        json(saved.intent),
      ],
    )
  ).rows[0];
  if (!row || row.state !== 'pending') throw stale();
  return (
    (
      await query(
        tx,
        measured,
        `SELECT * FROM semantic.identity_epoch_mapping_head WHERE partition_no=$1 AND job_id=$2 FOR UPDATE`,
        [identityJobPartition(job), job.jobId],
      )
    ).rows[0] ?? null
  );
}
async function saveStep(
  tx: CommandTransaction,
  job: IdentityJobRef,
  scope: string,
  frontier: IdentityFrontier,
  measured: Work,
) {
  recordIdentityEpochNativeCommit(tx, 'mapping');
  registerCommandCallback(tx, async (id) => {
    const result = await query(
      tx,
      measured,
      `INSERT INTO semantic.identity_epoch_step(partition_no,transaction_id,native_epoch,native_position,job_id,job_epoch,step,version,scope_digest,frontier,state,work)
      SELECT partition_no,transaction_id,epoch,position,$3,$4,'mapping',1,$5,$6,$7,$8 FROM semantic.identity_epoch_native_commit WHERE partition_no=$1 AND transaction_id=$2 RETURNING transaction_id`,
      [
        identityJobPartition(job),
        id,
        job.jobId,
        job.epoch.toString(),
        scope,
        json(frontier),
        frontier.after[1] === 'complete' ? 'complete' : 'more',
        json(measured),
      ],
    );
    if (result.rowCount !== 1) throw unavailable();
  });
}

function headerTargets(saved: Saved, head: Head) {
  const targets: Array<{ home: number; terminal: string; output: Output | undefined; input: Input | undefined }> =
    head.outputs
      .filter((output) => output.count > 0)
      .map((output) => ({
        home: output.home,
        terminal: output.terminal,
        output,
        input: saved.inputs.find((input) => input.terminal === output.terminal),
      }));
  for (const input of saved.inputs)
    if (!targets.some((t) => t.terminal === input.terminal))
      targets.push({ home: input.control_partition, terminal: input.terminal, input, output: undefined });
  return targets;
}
async function reserveGeneration(
  tx: CommandTransaction,
  job: IdentityJobRef,
  home: number,
  terminal: string,
  generation: string,
  measured: Work,
  closure = false,
) {
  if (
    !closure &&
    (
      await query(
        tx,
        measured,
        `SELECT original FROM semantic.identity_epoch_bootstrap_row WHERE partition_no=$1 LIMIT 1`,
        [home],
      )
    ).rowCount
  )
    throw unavailable('Bootstrap export custody must be settled before allocating an output generation');
  if (!closure && (await query(tx, measured, identityGenerationCapacitySql, [home, job.jobId])).rowCount)
    throw unavailable('Prior native generation awaits minimizer and empty-range custody');
  const existing = (
    await query(
      tx,
      measured,
      `SELECT slot,job_id FROM semantic.identity_epoch_mapping_generation WHERE partition_no=$1 AND generation=$2 FOR UPDATE`,
      [home, generation],
    )
  ).rows[0];
  if (existing) {
    if (existing.job_id !== job.jobId) throw unavailable('Retained generation belongs to another native attempt');
    return;
  }
  const row = (
    await query(
      tx,
      measured,
      `INSERT INTO semantic.identity_epoch_mapping_generation(partition_no,slot,job_id,generation,terminal)
    SELECT $1,s.slot,$2,$3,$4 FROM generate_series(0,3) s(slot) WHERE NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_mapping_generation g WHERE g.partition_no=$1 AND g.slot=s.slot) ORDER BY s.slot LIMIT 1 ON CONFLICT DO NOTHING RETURNING slot`,
      [home, job.jobId, generation, terminal],
    )
  ).rows[0];
  if (!row) throw unavailable('Retained native generations exhaust the existing G+4P budget');
}
async function effectGate(
  tx: CommandTransaction,
  job: IdentityJobRef,
  point: MappingPoint | null,
  published: PublishedPoints,
  measured: Work,
  transactionId: string,
) {
  const frame = mappingSourceFrames.get(tx);
  if (!point || !frame || (frame.targets.size > 0 && !frame.targets.has(point.destination)))
    throw unavailable('A local mapping plan requires exactly one native Source destination');
  await gate(tx, job, point, published, measured, transactionId);
  await identityEpochStore().admitHomeEffect(tx, {
    kind: 'structural',
    original: point.original,
    destination: point.destination,
    job,
  });
  frame.targets.add(point.destination);
}
async function withdrawMappingSourcePoint(
  tx: CommandTransaction,
  job: IdentityJobRef,
  saved: Saved,
  original: string,
  measured: Work,
) {
  const frame = mappingSourceFrames.get(tx);
  if (!frame) throw unavailable('A local mapping plan requires exactly one native Source destination');
  const status = await beginIdentityMappingPointWithdrawal(
    tx,
    {
      job,
      unit: frame.unit,
      scopeDigest: saved.scope_digest,
      planDigest: frame.planDigest,
      original,
      foreignUnregistered: frame.foreignUnregistered,
      inputs: saved.inputs.map((input) => ({
        terminal: input.terminal,
        generation: input.generation,
        basisVersion: input.basis_version,
        controlPartition: input.control_partition,
        ownerEpoch: input.owner_epoch,
      })),
    },
    measured,
  );
  return status === 'withdrawn';
}
// The Page store needs the original command object for its home and clock.
// Charge its bounded point statements on this unit, including repair admission.
async function withPageWork<T>(tx: CommandTransaction, measured: Work, run: () => Promise<T>): Promise<T> {
  const original = tx.query;
  tx.query = new Proxy(original, {
    async apply(statement, client, args) {
      const [config, params] = args;
      measured.statements++;
      measured.bytes += Buffer.byteLength(JSON.stringify((typeof config === 'string' ? params : config.values) ?? []));
      const result = await Reflect.apply(statement, client, args);
      measured.points += result.rowCount ?? 0;
      measured.bytes += Buffer.byteLength(JSON.stringify(result.rows));
      return result;
    },
  });
  try {
    return await run();
  } finally {
    tx.query = original;
  }
}

async function repairMemberPage(tx: CommandTransaction, change: Change, terminal: string, measured: Work) {
  if (terminal === change.original) return;
  const origin = change.pageOrigin;
  if (!origin) throw stale();
  await withPageWork(tx, measured, () =>
    enqueueSubjectPageRepair(tx, {
      subject: { route: routed(terminal), id: terminal },
      cause: 'continuation',
      delivery: {
        owner: { kind: 'subject', route: routed(change.original), key: change.original },
        eventId: `identity:${origin.changeId}:${terminal}`,
        ...origin,
      },
    }),
  );
}

async function apply(
  tx: CommandTransaction,
  job: IdentityJobRef,
  saved: Saved,
  head: Head,
  plan: Plan,
  point: MappingPoint | null,
  published: PublishedPoints,
  measured: Work,
  transactionId: string,
  events: CommandEvent[],
): Promise<Plan> {
  if (currentCommand(tx).basis !== null || currentCommand(tx).partition !== plan.home) throw stale();
  const change = head.change;
  const keys = head.frontier.after.slice(2);
  if (plan.action === 'input' || plan.action === 'complete') {
    await admitGroupEffect(tx, job, saved, plan.home, measured);
    return plan;
  }
  if (plan.action === 'headers') {
    await admitGroupEffect(tx, job, saved, plan.home, measured);
    const target = headerTargets(saved, head)[Number(plan.payload!.index)]!;
    const owner = await readPartition(tx, plan.home);
    if (!owner || owner.writeState !== 'active') throw unavailable();
    if (target.input) {
      const before = (
        await query(
          tx,
          measured,
          `SELECT * FROM semantic.identity_epoch_group WHERE partition_no=$1 AND terminal=$2 FOR UPDATE`,
          [plan.home, target.terminal],
        )
      ).rows[0];
      if (
        !before ||
        before.generation !== target.input.generation ||
        before.pending_job !== job.jobId ||
        BigInt(before.pending_epoch) !== job.epoch ||
        before.owner_epoch !== owner.epoch
      )
        throw stale();
      if (target.output) {
        const changed = await query(
          tx,
          measured,
          `UPDATE semantic.identity_epoch_mapping_generation SET generation=$3 WHERE partition_no=$1 AND generation=$2 AND job_id=$4`,
          [plan.home, target.output.generation, target.input.generation, job.jobId],
        );
        if (changed.rowCount !== 1) throw stale();
      } else await reserveGeneration(tx, job, plan.home, target.terminal, target.input.generation, measured);
      await query(
        tx,
        measured,
        `UPDATE semantic.identity_epoch_group SET generation=$3,observed_count=$4,version=version+1,ready=$5 WHERE partition_no=$1 AND terminal=$2`,
        [
          plan.home,
          target.terminal,
          target.output?.generation ?? job.jobId,
          target.output?.count ?? 0,
          !!target.output,
        ],
      );
    } else {
      const source = saved.inputs.find(
        (input) =>
          saved.intent.kind !== 'merge' &&
          (input.terminal === saved.intent.original ||
            (saved.intent.kind === 'repoint' ? input.terminal !== saved.intent.terminal : true)),
      );
      const expected = target.terminal === saved.remainder_terminal ? Number(source?.original_count) - 1 : 1;
      if (!target.output || !source || source.control_partition !== plan.home || target.output.count !== expected)
        throw stale();
      const basis = (
        await query(
          tx,
          measured,
          `SELECT published_epoch FROM semantic.identity_epoch_group WHERE partition_no=$1 AND terminal=$2 AND pending_job=$3 AND pending_epoch=$4`,
          [plan.home, source.terminal, job.jobId, job.epoch.toString()],
        )
      ).rows[0];
      if (!basis) throw stale();
      const installed = await query(
        tx,
        measured,
        `INSERT INTO semantic.identity_epoch_group(partition_no,terminal,observed_count,generation,owner_epoch,version,ready,pending_job,pending_epoch,published_epoch)
        VALUES($1,$2,$3,$4,$5,1,true,$6,$7,$8)
        ON CONFLICT(partition_no,terminal) DO UPDATE SET observed_count=$3,generation=$4,version=semantic.identity_epoch_group.version+1,
          ready=true,pending_job=$6,pending_epoch=$7,published_epoch=$8
        WHERE semantic.identity_epoch_group.owner_epoch=$5 AND NOT semantic.identity_epoch_group.ready
          AND semantic.identity_epoch_group.observed_count=0 AND semantic.identity_epoch_group.pending_job IS NULL
        RETURNING terminal`,
        [
          plan.home,
          target.terminal,
          target.output.count,
          target.output.generation,
          owner.epoch,
          job.jobId,
          job.epoch.toString(),
          basis.published_epoch,
        ],
      );
      if (installed.rowCount !== 1) throw stale();
      // The new group has no current input header. Its generation spends G, not an extra slot.
      await query(
        tx,
        measured,
        `DELETE FROM semantic.identity_epoch_mapping_generation WHERE partition_no=$1 AND generation=$2 AND job_id=$3`,
        [plan.home, target.output.generation, job.jobId],
      );
    }
    return { ...plan, payload: null };
  }
  if (!change) throw stale();
  const sourceRoute = routed(change.original);
  const claimPoint = () => {
    if (!saved.scope_digest) throw stale();
    return effectGate(tx, job, point, published, measured, transactionId);
  };
  if (plan.action === 'source') {
    const owner = await readPartition(tx, plan.home);
    const source = (
      await query(
        tx,
        measured,
        `SELECT m.*,s.visibility,coalesce(d.revision,0) dirty_revision,coalesce(d.captured_revision,0) captured_revision
        FROM semantic.identity_epoch_mapping m JOIN semantic.subject s ON (s.route,s.subject_id)=(m.route,m.original)
        LEFT JOIN semantic.identity_epoch_dirty d ON (d.route,d.original)=(m.route,m.original)
        WHERE m.route=$1 AND m.original=$2 FOR UPDATE OF m`,
        [sourceRoute, change.original],
      )
    ).rows[0];
    if (
      !owner ||
      owner.writeState !== 'active' ||
      !source ||
      source.owner_epoch !== owner.epoch ||
      source.terminal !== change.previousTerminal ||
      BigInt(source.dirty_revision) !== BigInt(source.captured_revision)
    )
      throw stale();
    if (
      source.visibility !== 'visible' &&
      !(
        saved.intent.kind !== 'merge' &&
        saved.remainder_terminal !== null &&
        change.previousTerminal === saved.intent.original &&
        change.original !== saved.intent.original
      )
    )
      throw unavailable('Native ordinary merge eligibility changed');
    if (saved.intent.kind === 'unmerge' && change.original === saved.intent.original) {
      // This is a current native fact-version point, not a replay of an old DTO.
      // A changed fact/security basis cannot be reconstructed from a withdrawn projection.
      const inventory = (
        await query(
          tx,
          measured,
          `SELECT u.original FROM semantic.identity_epoch_mapping_undo u
          JOIN semantic.identity_epoch_mapping_effect e ON
            (e.partition_no,e.job_id,e.unit,e.transaction_id)=(u.partition_no,u.job_id,u.unit,u.transaction_id)
            AND e.job_epoch=u.job_epoch AND e.xmin=u.xmin
          JOIN semantic.identity_epoch_native_commit c ON
            (c.partition_no,c.transaction_id)=(e.partition_no,e.transaction_id) AND c.xmin=e.xmin AND c.purpose='mapping'
          JOIN semantic.subject s ON s.route=$1 AND s.subject_id=u.original
          JOIN LATERAL (SELECT revision FROM semantic.revision WHERE route=s.route AND subject_id=s.subject_id
            AND kind<>'merge' ORDER BY revision DESC LIMIT 1) fact ON true
          WHERE u.partition_no=$2 AND u.job_id=$3 AND u.job_epoch=$4 AND u.original=$5
            AND u.previous_terminal=u.original AND u.previous_terminal<>u.terminal
            AND u.fact_projection_complete AND u.fact_revision=fact.revision
            AND u.security_revision=s.security_revision AND u.release=$6
            AND c.epoch=$7 AND c.position<=$8`,
          [
            sourceRoute,
            plan.home,
            saved.intent.undoJob.jobId,
            saved.intent.undoJob.epoch.toString(),
            change.original,
            saved.intent.release,
            owner.epoch,
            owner.position.toString(),
          ],
        )
      ).rows[0];
      if (!inventory)
        throw unavailable('Published undo source lacks current native fact, security or withdrawal custody');
    }
    await query(
      tx,
      measured,
      `UPDATE semantic.identity_epoch_admission_source_hold SET closed=true WHERE partition_no=$1 AND job_id=$2 AND job_epoch=$3 AND original=$4 AND scope_digest=$5`,
      [plan.home, job.jobId, job.epoch.toString(), change.original, saved.scope_digest],
    );
    await claimPoint();
    const withdrawn = await withdrawMappingSourcePoint(tx, job, saved, change.original, measured);
    const decision = mappingSourceFrames.get(tx)?.decision;
    if (!decision) throw stale();
    await query(tx, measured, sourceEffect.sql, [
      sourceRoute,
      change.original,
      change.previousTerminal,
      change.terminal,
      saved.intent.release,
      transactionId,
      job.jobId,
      job.epoch.toString(),
      saved.scope_digest,
      head.unit + 1,
      decision,
    ]);
    if (withdrawn) await completeIdentityMappingPointWithdrawal(tx, change.original, measured);
    if (saved.intent.kind === 'unmerge') consumeRaw(measured, 2);
    if (change.previousTerminal === change.terminal) return plan;
    // This is the command which actually appends the redirect or restoration.
    // Carry its time in the committed result across released homes and retries.
    const pageOrigin = await withPageWork(tx, measured, async () => {
      const origin = await retainSubjectPageContinuation(tx, {
        subject: { route: sourceRoute, id: change.original },
        kind: change.terminal === change.original ? 'unverify' : 'merge',
        changeId: transactionId,
      });
      await invalidateSubjectPage(tx, change.original, transactionId, events);
      return origin;
    });
    return { ...plan, change: { ...change, pageOrigin } };
  }
  if (plan.action === 'restore') {
    if (saved.intent.kind !== 'unmerge' || change.original !== saved.intent.original) throw stale();
    await claimPoint();
    const owner = await readPartition(tx, plan.home);
    if (!owner || owner.writeState !== 'active') throw unavailable();
    const inventory = (
      await query(
        tx,
        measured,
        `WITH page AS MATERIALIZED (SELECT withdrawal.*,withdrawal.xmin AS source_xmin
          FROM semantic.identity_epoch_mapping_withdrawal withdrawal
          WHERE partition_no=$1 AND job_id=$2 AND original=$3
            AND (property,target,statement,filter,context)>($5::text,$6::uuid,$7::uuid,$8::uuid,$9::uuid)
          ORDER BY property,target,statement,filter,context LIMIT 1)
        SELECT w.row,c.transaction_id custody FROM page w
        LEFT JOIN semantic.identity_epoch_mapping_effect e ON
          (e.partition_no,e.job_id,e.unit,e.transaction_id)=(w.partition_no,w.job_id,w.unit,w.transaction_id)
          AND e.xmin=w.source_xmin AND e.job_epoch=$4
        LEFT JOIN semantic.identity_epoch_native_commit c ON
          (c.partition_no,c.transaction_id)=(e.partition_no,e.transaction_id) AND c.xmin=e.xmin AND c.purpose='mapping'
          AND c.epoch=$10 AND c.position<=$11`,
        [
          plan.home,
          saved.intent.undoJob.jobId,
          change.original,
          saved.intent.undoJob.epoch.toString(),
          keys[0] ?? '',
          keys[1] ?? NIL,
          keys[2] ?? NIL,
          keys[3] ?? NIL,
          keys[4] ?? NIL,
          owner.epoch,
          owner.position.toString(),
        ],
      )
    ).rows[0];
    consumeRaw(measured, inventory ? 1 : 0);
    if (!inventory) {
      await query(
        tx,
        measured,
        `UPDATE semantic.subject SET projection_pending=false WHERE route=$1 AND subject_id=$2`,
        [sourceRoute, change.original],
      );
      return { ...plan, frontier: next(head, 'member-remove'), payload: null };
    }
    if (!inventory.custody) throw unavailable('Undo withdrawal lacks its actual native effect receipt');
    const retained = inventory.row as Record<string, unknown>;
    const latest = (
      await query(
        tx,
        measured,
        `SELECT r.revision,s.security_revision FROM semantic.subject s JOIN LATERAL
        (SELECT revision FROM semantic.revision WHERE route=s.route AND subject_id=s.subject_id ORDER BY revision DESC LIMIT 1) r ON true
        WHERE s.route=$1 AND s.subject_id=$2`,
        [sourceRoute, change.original],
      )
    ).rows[0];
    if (!latest) throw stale();
    const row = {
      ...retained,
      roles: mergedRoles(saved.roles, retained.roles),
      source_revision: latest.revision,
      source_security_revision: latest.security_revision,
      target: retained.target_subject_id,
      present: true,
    };
    const cursor = [
      retained.property,
      retained.target_subject_id,
      retained.statement_id,
      retained.filter_value,
      retained.context_id,
    ] as string[];
    return {
      ...plan,
      frontier: next(head, retained.target_subject_id === NIL ? 'restore-outbound' : 'restore-target', cursor),
      payload: row,
    };
  }
  if (plan.action === 'restore-target' || plan.action === 'restore-outbound') {
    const outbound = plan.action === 'restore-outbound';
    const destination = outbound ? change.original : String(head.payload!.target);
    await claimPoint();
    let row = { ...head.payload! };
    if (!outbound) {
      const target = (
        await query(
          tx,
          measured,
          `SELECT s.type,r.revision FROM semantic.subject s JOIN LATERAL
          (SELECT revision FROM semantic.revision WHERE route=s.route AND subject_id=s.subject_id ORDER BY revision DESC LIMIT 1) r ON true
          WHERE s.route=$1 AND s.subject_id=$2`,
          [routed(destination), destination],
        )
      ).rows[0];
      if (!target) throw unavailable();
      row = { ...row, target_type: target.type, target_revision: target.revision };
    }
    await linkEffect(
      tx,
      outbound ? 'outbound' : 'inbound',
      routed(destination),
      transactionId,
      outbound
        ? row
        : { ...row, subject_id: destination, source_subject_id: change.original, order_key: row.source_order_key },
      measured,
    );
    return {
      ...plan,
      frontier: next(head, outbound ? 'restore' : 'restore-outbound', keys),
      payload: row,
    };
  }
  if (plan.action === 'links' || plan.action === 'outbound') {
    const outbound = plan.action === 'outbound';
    await claimPoint();
    const column = outbound ? 'target_subject_id' : 'source_subject_id';
    const row = (
      await query(
        tx,
        measured,
        `SELECT * FROM semantic.${outbound ? 'outbound_link' : 'inbound_link'} WHERE route=$1 AND subject_id=$2 AND present
      AND (property,${column},statement_id,filter_value,context_id)>($3::text,$4::uuid,$5::uuid,$6::uuid,$7::uuid)
      ORDER BY property,${column},statement_id,filter_value,context_id LIMIT 1`,
        [sourceRoute, change.original, keys[0] ?? '', keys[1] ?? NIL, keys[2] ?? NIL, keys[3] ?? NIL, keys[4] ?? NIL],
      )
    ).rows[0];
    consumeRaw(measured, row ? 1 : 0);
    if (!row) {
      if (outbound) {
        const sealed = await query(
          tx,
          measured,
          `INSERT INTO semantic.identity_epoch_mapping_undo(partition_no,job_id,job_epoch,original,previous_terminal,terminal,
            unit,transaction_id,fact_revision,security_revision,release,fact_projection_complete)
          SELECT $1,$2,$3,s.subject_id,$5,$6,$7,$8,f.revision,s.security_revision,$9,
            coalesce($5=s.subject_id AND s.security_revision=0 AND cp.epoch=b.epoch AND cp.position>=b.position,false)
          FROM semantic.subject s JOIN LATERAL (SELECT revision,recorded_transaction_id FROM semantic.revision
            WHERE route=s.route AND subject_id=s.subject_id AND kind<>'merge' ORDER BY revision DESC LIMIT 1) f ON true
          LEFT JOIN editorial.write_basis b ON b.partition_no=$1 AND b.transaction_id=f.recorded_transaction_id
          LEFT JOIN core.consumer_checkpoint cp ON cp.partition_no=$1 AND cp.consumer='semantic_links'
          WHERE s.route=$4 AND s.subject_id=$10`,
          [
            plan.home,
            job.jobId,
            job.epoch.toString(),
            sourceRoute,
            change.previousTerminal,
            change.terminal,
            head.unit + 1,
            transactionId,
            saved.intent.release,
            change.original,
          ],
        );
        if (sealed.rowCount !== 1) throw unavailable('Native fact basis is missing at withdrawal completion');
        await query(
          tx,
          measured,
          `UPDATE semantic.subject SET projection_pending=false WHERE route=$1 AND subject_id=$2`,
          [sourceRoute, change.original],
        );
      }
      return {
        ...plan,
        frontier: next(
          head,
          outbound
            ? 'member-remove'
            : saved.intent.kind === 'unmerge' && change.original === saved.intent.original
              ? 'restore'
              : 'outbound',
        ),
        payload: null,
      };
    }
    row.roles = await copiedRoles(
      tx,
      saved.roles,
      plan.home,
      outbound ? 'outbound_link' : 'inbound_link',
      row.erasure_key,
      measured,
    );
    const cursor = [row.property, row[column], row.statement_id, row.filter_value, row.context_id];
    if (!outbound)
      return {
        ...plan,
        frontier: next(
          head,
          change.previousTerminal !== change.original && change.previousTerminal !== change.terminal
            ? 'link-remove'
            : 'link-add',
          cursor,
        ),
        payload: row,
      };
    const latest = (
      await query(
        tx,
        measured,
        `SELECT r.revision,s.security_revision FROM semantic.subject s JOIN LATERAL(SELECT revision FROM semantic.revision WHERE route=s.route AND subject_id=s.subject_id ORDER BY revision DESC LIMIT 1) r ON true WHERE s.route=$1 AND s.subject_id=$2`,
        [sourceRoute, change.original],
      )
    ).rows[0];
    if (!latest) throw stale();
    const withdrawal = {
      ...row,
      source_revision: latest.revision,
      source_security_revision: latest.security_revision,
      present: false,
      target: row.target_subject_id,
    };
    await query(
      tx,
      measured,
      `INSERT INTO semantic.identity_epoch_mapping_withdrawal(partition_no,job_id,original,property,target,statement,filter,context,unit,transaction_id,row)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        plan.home,
        job.jobId,
        change.original,
        row.property,
        row.target_subject_id,
        row.statement_id,
        row.filter_value,
        row.context_id,
        head.unit + 1,
        transactionId,
        json(row),
      ],
    );
    await linkEffect(tx, 'outbound', sourceRoute, transactionId, withdrawal, measured);
    return {
      ...plan,
      frontier: next(head, row.target_subject_id === NIL ? 'outbound' : 'outbound-remove', cursor),
      payload: withdrawal,
    };
  }
  if (plan.action === 'link-remove') {
    const row = head.payload!;
    await claimPoint();
    await query(tx, measured, removeInboundEffect.sql, [
      routed(change.previousTerminal),
      change.previousTerminal,
      row.context_id,
      row.property,
      row.source_subject_id,
      row.statement_id,
      row.filter_value,
      row.source_revision,
      row.source_security_revision,
    ]);
    return { ...plan, frontier: next(head, 'link-add', keys) };
  }
  if (plan.action === 'link-add' || plan.action === 'outbound-remove') {
    const destination = plan.action === 'link-add' ? change.terminal : String(head.payload!.target);
    const row =
      plan.action === 'link-add'
        ? { ...head.payload!, subject_id: destination }
        : {
            ...head.payload!,
            subject_id: destination,
            source_subject_id: change.original,
            present: false,
            order_key: head.payload!.source_order_key,
          };
    await claimPoint();
    await linkEffect(tx, 'inbound', routed(destination), transactionId, row, measured);
    return { ...plan, frontier: next(head, plan.action === 'link-add' ? 'links' : 'outbound', keys) };
  }
  if (plan.action === 'member-remove') {
    await claimPoint();
    if (
      saved.receipt.kind === 'account-agent.unverify' &&
      saved.intent.kind === 'unmerge' &&
      change.original === saved.intent.original
    ) {
      const removed = await query(
        tx,
        measured,
        `DELETE FROM semantic.account_agent_subject WHERE route=$1 AND subject_id=$2 AND account_id=$3
           AND agent_id=$4 AND verified AND receipt_id=$5`,
        [
          routed(change.previousTerminal),
          change.previousTerminal,
          saved.receipt.account,
          change.original,
          saved.intent.verificationReceipt,
        ],
      );
      if (removed.rowCount !== 1) throw stale();
    }
    await query(tx, measured, `DELETE FROM semantic.merge_member WHERE route=$1 AND subject_id=$2 AND member_id=$3`, [
      routed(change.previousTerminal),
      change.previousTerminal,
      change.original,
    ]);
    await repairMemberPage(tx, change, change.previousTerminal, measured);
    await query(
      tx,
      measured,
      `UPDATE semantic.identity_epoch_member_dirty SET captured_revision=revision WHERE route=$1 AND terminal=$2 AND original=$3`,
      [routed(change.previousTerminal), change.previousTerminal, change.original],
    );
    return plan;
  }
  if (plan.action === 'member-add') {
    await claimPoint();
    const { receipt, intent } = saved;
    const verifying =
      receipt.kind === 'account-agent.verify' && intent.kind === 'merge' && change.original === intent.redirected;
    const reversing =
      receipt.kind === 'account-agent.unverify' && intent.kind === 'unmerge' && change.original === intent.original;
    if (verifying || reversing) {
      const installed = await query(
        tx,
        measured,
        `INSERT INTO semantic.account_agent_subject(route,subject_id,account_route,account_id,agent_id,verified,receipt_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
        [
          routed(change.terminal),
          change.terminal,
          routed(receipt.account),
          receipt.account,
          change.original,
          verifying,
          verifying ? receipt.receipt : null,
        ],
      );
      if (installed.rowCount !== 1) throw stale();
    }
    if (change.original !== change.terminal) {
      if (!change.pageOrigin) throw stale();
      await query(
        tx,
        measured,
        `INSERT INTO semantic.merge_member(route,subject_id,member_id,phase,cursor,publication_origin)
         VALUES($1,$2,$3,'done','[]',$4::jsonb) ON CONFLICT(route,subject_id,member_id) DO UPDATE
         SET phase='done',cursor='[]',publication_origin=excluded.publication_origin`,
        [routed(change.terminal), change.terminal, change.original, json(change.pageOrigin)],
      );
      await repairMemberPage(tx, change, change.terminal, measured);
    }
    await query(
      tx,
      measured,
      `UPDATE semantic.identity_epoch_member_dirty SET captured_revision=revision WHERE route=$1 AND terminal=$2 AND original=$3`,
      [routed(change.terminal), change.terminal, change.original],
    );
    return plan;
  }
  if (plan.action === 'output') {
    await admitGroupEffect(tx, job, saved, plan.home, measured);
    const output = head.outputs.find((o) => o.terminal === change.terminal)!;
    await reserveGeneration(tx, job, output.home, output.terminal, output.generation, measured);
    const result = await query(
      tx,
      measured,
      `INSERT INTO semantic.identity_epoch_original(partition_no,generation,original,terminal,source_partition,source_generation,present)
      VALUES($1,$2,$3,$4,$5,$6,true) ON CONFLICT(partition_no,generation,original) DO NOTHING RETURNING original`,
      [
        output.home,
        output.generation,
        change.original,
        output.terminal,
        homeOf(change.original),
        change.sourceGeneration,
      ],
    );
    if (result.rowCount !== 1) throw stale();
    const outputs = head.outputs.map((o) => (o.terminal === output.terminal ? { ...o, count: o.count + 1 } : o));
    if (outputs.some((o) => o.count > 4096)) throw stale();
    return { ...plan, outputs };
  }
  if (plan.action === 'mapping') {
    const output = head.outputs.find((o) => o.terminal === change.terminal)!;
    await claimPoint();
    const owner = await readPartition(tx, plan.home);
    if (!owner || owner.writeState !== 'active') throw unavailable();
    const withdrawn = await withdrawMappingSourcePoint(tx, job, saved, change.original, measured);
    await query(
      tx,
      measured,
      `UPDATE semantic.identity_epoch_dirty SET captured_revision=revision WHERE route=$1 AND original=$2`,
      [sourceRoute, change.original],
    );
    const updated = await query(
      tx,
      measured,
      `UPDATE semantic.identity_epoch_mapping SET terminal=$3,control_group=$3,control_partition=$4,epoch=$5,origin='published',recorded_transaction_id=$6,owner_epoch=$7,source_revision=coalesce((SELECT revision FROM semantic.identity_epoch_dirty WHERE route=$1 AND original=$2),0)
      WHERE route=$1 AND original=$2 AND terminal=$8`,
      [
        sourceRoute,
        change.original,
        change.terminal,
        output.home,
        job.epoch.toString(),
        transactionId,
        owner.epoch,
        change.previousTerminal,
      ],
    );
    if (updated.rowCount !== 1) throw stale();
    if (withdrawn) await completeIdentityMappingPointWithdrawal(tx, change.original, measured);
    return plan;
  }
  throw stale();
}
async function linkEffect(
  tx: CommandTransaction,
  direction: 'inbound' | 'outbound',
  route: number,
  transactionId: string,
  row: Record<string, unknown>,
  measured: Work,
) {
  if (Array.isArray(row.roles)) bindSemanticProducerRoles(tx, row.roles as SemanticCopyRole[]);
  await query(tx, measured, (direction === 'inbound' ? inboundEffect : outboundEffect).sql, [
    route,
    transactionId,
    json([row]),
  ]);
}

/** Exact source-record provenance is bounded and travels with its one-row intent. */
function mergedRoles(jobRoles: SemanticCopyRole[], copied: unknown): SemanticCopyRole[] {
  const rows = Array.isArray(copied) ? (copied as SemanticCopyRole[]) : [];
  const roles = [...new Map([...jobRoles, ...rows].map((r) => [`${r.account_id}:${r.role}`, r])).values()];
  if (rows.length > 8 || roles.length > 8) throw unavailable('Native copied mapping role bound exceeded');
  return roles;
}
async function copiedRoles(
  tx: CommandTransaction,
  jobRoles: SemanticCopyRole[],
  home: number,
  store: string,
  recordKey: string,
  measured: Work,
): Promise<SemanticCopyRole[]> {
  const rows = (
    await query(
      tx,
      measured,
      `SELECT account_id::text,role FROM semantic.erasure_locator
    WHERE partition_no=$1 AND store=$2 AND record_key=$3 ORDER BY account_id,role LIMIT 9`,
      [home, store, recordKey],
    )
  ).rows as SemanticCopyRole[];
  return mergedRoles(jobRoles, rows);
}
async function gate(
  tx: CommandTransaction,
  job: IdentityJobRef,
  { destination, original, previous, withdrawingSource }: MappingPoint,
  published: PublishedPoints,
  measured: Work,
  transactionId: string,
) {
  const route = routed(destination);
  if (currentCommand(tx).partition !== partitionOf(route)) throw stale();
  await query(tx, measured, `SELECT subject_id FROM semantic.subject WHERE route=$1 AND subject_id=$2 FOR UPDATE`, [
    route,
    destination,
  ]);
  const { fence, gate } = published;
  // Reuse only the exact released frames still present under the destination lock.
  const fenced = await query(
    tx,
    measured,
    `INSERT INTO semantic.identity_epoch_mapping_fence AS f(route,destination,job_id,job_epoch,transaction_id)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(route,destination) DO UPDATE SET
      job_id=excluded.job_id,job_epoch=excluded.job_epoch,transaction_id=excluded.transaction_id
    WHERE (f.job_id,f.job_epoch)=($3,$4) OR (
      (f.transaction_id,f.xmin::text)=($6,$7)
      AND EXISTS (SELECT 1 FROM core.partition p WHERE p.partition_no=$1/16 AND p.epoch=$8 AND p.write_state='active')
    ) RETURNING destination`,
    [
      route,
      destination,
      job.jobId,
      job.epoch.toString(),
      transactionId,
      fence?.transaction_id ?? null,
      fence?.creator_xid ?? null,
      fence?.native_epoch ?? null,
    ],
  );
  if (fenced.rowCount !== 1) throw unavailable('Another native mapping attempt fences this destination');
  // An imported group can leave the original's unclaimed birth gate even
  // when its terminal is local. Only the Source arm can rebind it. The
  // following withdrawal must prove the current custody in this command.
  const row = (
    await query(
      tx,
      measured,
      `WITH source AS MATERIALIZED (
       SELECT m.terminal,m.epoch,m.origin,m.owner_epoch,m.closure_state,m.control_partition,m.control_group,
              m.closure_generation,m.closure_incarnation
       FROM semantic.identity_epoch_mapping m
       JOIN core.partition p ON p.partition_no=$1/16 AND p.epoch=m.owner_epoch AND p.write_state='active'
       WHERE m.route=$1 AND m.original=$2
     )
     INSERT INTO semantic.identity_epoch_home_gate AS g
       (route,destination,original,terminal,epoch,pending_job,pending_epoch,recorded_transaction_id)
     SELECT $1,$2,$3,source.terminal,source.epoch,$5,$6,$7 FROM source
     ON CONFLICT(route,destination,original) DO UPDATE SET
       terminal=CASE WHEN g.pending_job IS DISTINCT FROM $5 AND g.terminal<>$4 THEN excluded.terminal ELSE g.terminal END,
       epoch=CASE WHEN g.pending_job IS DISTINCT FROM $5 AND g.terminal<>$4 THEN excluded.epoch ELSE g.epoch END,
       pending_job=$5,pending_epoch=$6,recorded_transaction_id=$7
     WHERE (g.pending_job,g.pending_epoch)=($5,$6)
       OR (g.pending_job IS NULL AND (g.terminal=$4 OR (
        $8::boolean AND g.destination=g.original AND g.terminal=g.original
        AND EXISTS (
         SELECT 1 FROM source
         JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(g.route,g.original,1)
          AND r.kind='create' AND r.recorded_transaction_id=g.recorded_transaction_id AND r.xmin=g.xmin
         WHERE source.closure_state='active' AND source.control_group=$4 AND source.terminal=$4
          AND (source.control_partition<>$1/16 OR (
            source.control_partition=$1/16 AND source.origin='published' AND source.epoch=g.epoch
            AND EXISTS (
              SELECT 1 FROM semantic.identity_epoch_group h
              WHERE h.partition_no=source.control_partition AND h.terminal=source.control_group
                AND h.owner_epoch=source.owner_epoch AND h.generation=source.closure_generation
                AND h.closure_incarnation=source.closure_incarnation AND h.closure_state='open'
                AND h.pending_job=$5 AND h.pending_epoch=$6
            )
          ))
        )
       ))) OR (
        (g.recorded_transaction_id,g.xmin::text)=($9,$10)
        AND EXISTS (SELECT 1 FROM source WHERE owner_epoch=$11 AND (
          g.terminal=$4 OR (g.destination=g.original AND source.origin='published' AND source.terminal=$4)
        ))
       )
     RETURNING original`,
      [
        route,
        destination,
        original,
        previous,
        job.jobId,
        job.epoch.toString(),
        transactionId,
        withdrawingSource,
        gate?.transaction_id ?? null,
        gate?.creator_xid ?? null,
        gate?.native_epoch ?? null,
      ],
    )
  ).rows[0];
  if (!row) throw stale();
}

async function admitGroupEffect(
  tx: CommandTransaction,
  job: IdentityJobRef,
  saved: Saved,
  home: number,
  measured: Work,
) {
  const input = saved.inputs.find((i) => i.control_partition === home);
  if (!input) throw unavailable('Output has no admitted native control-home anchor');
  const group = (
    await query(
      tx,
      measured,
      `SELECT generation FROM semantic.identity_epoch_group WHERE partition_no=$1 AND terminal=$2`,
      [home, input.terminal],
    )
  ).rows[0];
  if (!group) throw stale();
  await identityEpochStore().admitHomeEffect(tx, {
    kind: 'structural',
    job,
    original: input.terminal,
    controlGroup: { terminal: input.terminal, generation: group.generation },
  });
}

/** A transient one-row intent is removed only after released, exact control custody. */
async function cleanCustodiedPayload(
  pool: Pool,
  job: IdentityJobRef,
  unit: number,
  measured: Work,
  roles: SemanticCopyRole[],
) {
  if (unit === 0) return;
  const saved = await withReadTransaction(
    pool,
    async (tx) =>
      (
        await query(
          tx,
          measured,
          `SELECT p.home,r.native_transaction_id FROM semantic.identity_epoch_mapping_plan p
    JOIN semantic.identity_epoch_effect_receipt r ON (r.partition_no,r.job_id,r.step,r.effect_key)=(p.partition_no,p.job_id,'mapping',p.unit::text)
    WHERE p.partition_no=$1 AND p.job_id=$2 AND p.unit=$3`,
          [identityJobPartition(job), job.jobId, unit],
        )
      ).rows[0],
  );
  if (!saved?.native_transaction_id) throw unavailable('Mapping payload lacks released control custody');
  await runCommand(pool, { partition: saved.home, deadline: Date.now() + 5000 }, async (tx) => {
    const removed = await query(
      tx,
      measured,
      `DELETE FROM semantic.identity_epoch_mapping_payload p USING semantic.identity_epoch_mapping_effect e
      WHERE (p.partition_no,p.job_id,p.unit)=(e.partition_no,e.job_id,e.unit) AND p.partition_no=$1 AND p.job_id=$2 AND p.unit=$3 AND e.transaction_id=$4 RETURNING p.unit`,
      [saved.home, job.jobId, unit, saved.native_transaction_id],
    );
    if (!removed.rowCount) return noEffect(null);
    bindSemanticProducerRoles(tx, roles);
    return { value: null, events: [wake(job, saved.home)] };
  });
}

/** Native closure allocations share the mapping inventory; no fifth slot or inverse ledger. */
export async function reserveIdentityTerminalClosure(
  tx: CommandTransaction,
  reservation: string,
  terminal: string,
  copies: number,
  coalesce = true,
): Promise<string> {
  const command = currentCommand(tx);
  return reserveClosureCopies(tx, command.partition, command.transactionId, reservation, terminal, copies, coalesce);
}

async function reserveClosureCopies(
  tx: CommandTransaction,
  partition: number,
  transactionId: string,
  reservation: string,
  terminal: string,
  copies: number,
  coalesce: boolean,
): Promise<string> {
  if (!Number.isInteger(copies) || copies < 0 || copies > 4096) throw new RangeError('Closure copy bound');
  const measured: Work = { rows: 0, points: 0, statements: 0, bytes: 0, engineRequests: 0 };
  // Provisional copies share physical inventory, never execution funds. This
  // applies at receiving homes too: a long cohome prefix must not consume one
  // slot per export before its later terminal seed can be scanned.
  let allocation = reservation;
  if (coalesce) {
    const shared = (
      await tx.query(
        `SELECT generation,erasure_key FROM semantic.identity_epoch_mapping_generation
      WHERE partition_no=$1 AND closure_source_pool AND closure_copies+$2<=4096 ORDER BY slot LIMIT 1 FOR UPDATE`,
        [partition, copies],
      )
    ).rows[0];
    allocation = shared?.generation ?? transactionId;
  }
  await reserveGeneration(tx, { jobId: allocation, epoch: 1n }, partition, terminal, allocation, measured, true);
  const allocated = await tx.query(
    `UPDATE semantic.identity_epoch_mapping_generation SET closure_copies=closure_copies+$3,
       closure_source_pool=closure_source_pool OR $4
     WHERE partition_no=$1 AND generation=$2 AND job_id=$2 AND closure_copies+$3<=4096 RETURNING slot`,
    [partition, allocation, copies, coalesce],
  );
  if (allocated.rowCount !== 1) throw unavailable('Closure physical copies exhaust their reserved generation');
  return allocation;
}
