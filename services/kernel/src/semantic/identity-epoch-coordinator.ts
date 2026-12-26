import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { runCommand } from '../command/command.ts';
import type { WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { stepIdentityEpochAdmission } from './identity-epoch-admission.ts';
import { hasIdentityGenerationToReclaim, stepIdentityGenerationReclaim } from './identity-generation-reclaim.ts';
import { withIdentitySourceConsumerMaintenance } from './identity-source-consumer-maintenance.ts';
import type {
  IdentityJobRef,
  IdentityStepName,
  IdentityStepProgress,
  IdentityStepReceipt,
  ResumeIdentityEpochJob,
  WaitIdentityEpochPublished,
} from './identity-adapters/identity-epoch-contract.ts';
import {
  SEARCH_IDENTITY_WRITER_REQUEST,
  SEARCH_IDENTITY_WRITER_ACCEPT,
  SEARCH_IDENTITY_WRITER_DISPATCH,
  type IdentityEpochParticipantPorts,
  type IdentityStepReceiptLocator,
  type LibraryDirectoryTicketTurn,
} from './contract/identity-epoch-ports.ts';
import type { SearchCurrentnessPort } from './contract/domain-ports.ts';
import { createIdentityCoordination, type IdentityCoordination } from './application/identity-coordination.ts';
import {
  identityEpochNext,
  identityEpochReceiptLocator,
  identityEpochWorkflowId,
  IDENTITY_EPOCH_SEGMENT_PAGES,
  IDENTITY_EPOCH_WAIT_INTERVAL_MS,
  type IdentityEpochNext,
} from './core/identity-epoch-sequence.ts';
import { stepIdentityEpochMapping } from './identity-epoch-mapping.ts';
import { identityEpochStore } from './identity-adapters/index.ts';
import { identityJobPartition } from './identity-adapters/identity-epoch-contract.ts';
import {
  IdentityEpochStoreError,
  LibraryDirectoryTicketContinuation,
  LibraryIdentityWorkAdvanced,
  LibraryIdentityWorkPending,
} from './contract/identity-errors.ts';
import { registeredSemanticDomain } from './adapters/registry.ts';
import control from './identity-epoch-coordinator-control.sql';
import { withReadTransaction } from './read.ts';

const workflowName = 'semantic.identityEpoch';
const queueName = 'governance';
type JobLocator = Readonly<{ jobId: string; epoch: string }>;
type ReceiptLocator = IdentityStepReceiptLocator;
type Next = IdentityEpochNext;
type WorkflowState = Readonly<{ status: string; nextSegment: number | null }> | null;
type Installation = Readonly<{
  client: WorkContext['client'];
  identity: IdentityCoordination<Pool> | null;
  read: (job: JobLocator) => Promise<Next>;
  status: (id: string) => Promise<WorkflowState>;
}>;

// Only immutable deployment wiring is retained here. Native job, frontier and ACK truth is always reread.
const installations = new WeakMap<Pool, Installation>();
const unavailable = (detail: string) => new IdentityEpochStoreError('identity_epoch_unavailable', detail);
const invalidProgress = () =>
  new IdentityEpochStoreError('identity_step_receipt_invalid', 'Identity producer returned an invalid scoped locator');
const noProgress = () =>
  new IdentityEpochStoreError(
    'identity_epoch_no_progress',
    'Native identity work did not advance its committed receipt',
  );
function locator(job: IdentityJobRef): JobLocator {
  identityJobPartition(job);
  if (typeof job.epoch !== 'bigint' || job.epoch <= 0n) throw new TypeError('Invalid native identity epoch');
  return { jobId: job.jobId, epoch: job.epoch.toString() };
}
function nativeJob(job: JobLocator): IdentityJobRef {
  if (!/^[1-9][0-9]*$/.test(job.epoch)) throw new TypeError('Invalid durable identity epoch');
  const ref = { jobId: job.jobId, epoch: BigInt(job.epoch) };
  locator(ref);
  return ref;
}
async function readWorkflowState(client: WorkContext['client'], id: string): Promise<WorkflowState> {
  const workflow = await client.getWorkflow(id);
  if (!workflow) return null;
  const output = workflow.output;
  const nextSegment =
    output && typeof output === 'object' && 'nextSegment' in output && typeof output.nextSegment === 'number'
      ? output.nextSegment
      : null;
  return { status: workflow.status, nextSegment };
}

// Command callers can enqueue on a separate worker. Only a workflow
// outside a step can record another durable step in its own history.
function workflowStatus(binding: Installation): Installation['status'] {
  return DBOS.isInWorkflow() && !DBOS.isInStep() ? binding.status : (id) => readWorkflowState(binding.client, id);
}

/** Select the first absent segment, or append after the first terminal workflow failure. */
async function recoverySegment(
  status: Installation['status'],
  job: JobLocator,
  published: boolean,
): Promise<number | null> {
  for (let segment = 0; ; segment++) {
    const workflow = await status(identityEpochWorkflowId(job, segment));
    if (!workflow) return segment;
    if (workflow.status === 'SUCCESS') {
      if (published && workflow.nextSegment === null) {
        if (!(await status(identityEpochWorkflowId(job, segment + 1)))) return segment + 1;
        continue;
      }
      if (workflow.nextSegment !== segment + 1 || !Number.isSafeInteger(workflow.nextSegment)) throw noProgress();
      continue;
    }
    if (workflow.status === 'ERROR' || workflow.status === 'MAX_RECOVERY_ATTEMPTS_EXCEEDED') {
      if (!(await status(identityEpochWorkflowId(job, segment + 1)))) return segment + 1;
      continue;
    }
    if (workflow.status === 'CANCELLED')
      throw new IdentityEpochStoreError('identity_effect_stale', 'Cancelled native identity work cannot be resumed');
    // A live original or continuation already owns this saved job.
    return null;
  }
}

/** Observe only this job's native control home, releasing the snapshot before another command or engine. */
async function readNext(pool: Pool, ref: IdentityJobRef): Promise<Next> {
  return withReadTransaction(pool, async (tx) => {
    const row = (await tx.query(control.sql, [identityJobPartition(ref), ref.jobId, String(ref.epoch)])).rows[0];
    if (!row) throw unavailable('Native identity job, control or current owner is unavailable');
    const next = identityEpochNext({
      job: ref,
      jobState: row.state,
      mappingComplete: row.mapping_complete,
      searchComplete: row.search_complete,
      libraryComplete: row.library_complete,
      control: {
        publishedEpoch: BigInt(row.published_epoch),
        pendingJob: row.pending_job,
        pendingEpoch: row.pending_epoch === null ? null : BigInt(row.pending_epoch),
        prepareJob: row.prepare_job,
        prepareEpoch: row.prepare_epoch === null ? null : BigInt(row.prepare_epoch),
      },
    });
    if (next === 'publication-control-disagrees') throw unavailable('Native publication and control custody disagree');
    if (next === 'reservation-lost') throw unavailable('Native identity job no longer owns its control reservation');
    return next;
  });
}

function receiptLocator(ref: IdentityJobRef, step: IdentityStepName, progress: IdentityStepProgress): ReceiptLocator {
  const checked = identityEpochReceiptLocator(ref, step, progress);
  if (!checked.ok) throw checked.reason === 'no-progress' ? noProgress() : invalidProgress();
  return { ...checked.locator, job: locator(ref) };
}
function nativeReceipt(receipt: ReceiptLocator): IdentityStepReceipt {
  return {
    ...receipt,
    job: nativeJob(receipt.job),
    native: { ...receipt.native, position: BigInt(receipt.native.position) },
  };
}

function installed(pool: Pool): Installation & { identity: IdentityCoordination<Pool> } {
  const binding = installations.get(pool);
  if (!binding?.identity)
    throw unavailable('Fixed identity participants or trusted Search configuration are unavailable');
  return binding as Installation & { identity: IdentityCoordination<Pool> };
}

/** Trusted registration only. The composition root supplies the fixed participants; null leaves the coordinator
 * unavailable. There is no caller-selected participant list or mutable installation setter.
 * Produce runs inside the original Source maintenance frame. The writer runs through a separate owned step.
 */
export function registerIdentityEpochCoordinator(
  context: WorkContext,
  participants: IdentityEpochParticipantPorts<Pool> | null,
  prepareCanonicalWriter?: SearchCurrentnessPort<Pool>['prepareCanonicalWriter'],
): void {
  if (installations.has(context.pool)) throw new Error('Identity epoch coordinator is already registered');
  const read = DBOS.registerStep(async (job: JobLocator) => readNext(context.pool, nativeJob(job)), {
    name: `${workflowName}.read`,
    ...COMMAND_STEP_RETRIES,
  });
  const status = DBOS.registerStep(async (id: string) => readWorkflowState(context.client, id), {
    name: `${workflowName}.status`,
    ...COMMAND_STEP_RETRIES,
  });
  const admission = DBOS.registerStep(
    async (job: JobLocator) => {
      const result = await stepIdentityEpochAdmission(context.pool, nativeJob(job));
      if (result.state === 'preparing' && result.work.rows === 0) throw noProgress();
    },
    { name: `${workflowName}.admission`, ...COMMAND_STEP_RETRIES },
  );
  const reclaim = DBOS.registerStep((job: JobLocator) => stepIdentityGenerationReclaim(context.pool, nativeJob(job)), {
    name: `${workflowName}.reclaim`,
    ...COMMAND_STEP_RETRIES,
  });
  const produce = DBOS.registerStep(
    async (job: JobLocator, step: IdentityStepName, ticket?: LibraryDirectoryTicketTurn) => {
      const ref = nativeJob(job);
      if (ticket && step !== 'library-private-follow-counts') throw invalidProgress();
      const dispatched = installed(context.pool).identity.dispatch(step, stepIdentityEpochMapping);
      if ('kind' in dispatched) throw unavailable('Identity coordinator received a control step');
      return withIdentitySourceConsumerMaintenance(
        {
          pool: context.pool,
          env: context.env,
          clock: context.clock,
          ...(step === 'library-private-follow-counts' ? { independentLibraryReceiver: true } : {}),
          ...(step === 'search-canonical-index' ? { independentSearchReceiver: true } : {}),
        },
        { deadline: Date.now() + 30_000 },
        async () => {
          // The producer rereads its saved frontier and commits locally. Its home has been released on return.
          let progress: IdentityStepProgress;
          try {
            progress =
              step === 'library-private-follow-counts'
                ? await dispatched.run(context.pool, ref, ticket ?? 'select-ticket')
                : await dispatched.run(context.pool, ref);
          } catch (error) {
            if (step === 'library-private-follow-counts' && error instanceof LibraryDirectoryTicketContinuation)
              return { libraryTicket: error.ticket };
            if (step === 'library-private-follow-counts' && error instanceof LibraryIdentityWorkAdvanced)
              return { libraryAdvanced: true as const };
            if (step === 'library-private-follow-counts' && error instanceof LibraryIdentityWorkPending)
              return { libraryPending: true as const };
            throw error;
          }
          return {
            receipt: receiptLocator(ref, step, progress),
            state: progress.state,
            writerRequested:
              step === 'search-canonical-index' &&
              progress.state === 'more' &&
              (progress.frontier.after[3] === SEARCH_IDENTITY_WRITER_REQUEST ||
                progress.frontier.after[3] === SEARCH_IDENTITY_WRITER_ACCEPT ||
                progress.frontier.after[3] === SEARCH_IDENTITY_WRITER_DISPATCH),
          };
        },
      );
    },
    { name: `${workflowName}.produce`, ...COMMAND_STEP_RETRIES },
  );
  const prepareSearchWriter = DBOS.registerStep(
    async (request: ReceiptLocator) => {
      if (!prepareCanonicalWriter) throw unavailable('Canonical Search writer preparation is unavailable');
      const writer = await prepareCanonicalWriter(context.pool, nativeReceipt(request));
      // Older durable results have no continuation hint and replay their original producer call.
      return { ...writer, resumeRequest: writer.state === 'progress' };
    },
    { name: `${workflowName}.prepareSearchWriter`, ...COMMAND_STEP_RETRIES },
  );
  const reconcile = DBOS.registerStep(
    async (receipt: ReceiptLocator) => {
      // The Store independently rereads the committed local record, scope and receiving effect custody.
      await identityEpochStore().reconcileStepReceipt(context.pool, nativeReceipt(receipt));
    },
    { name: `${workflowName}.reconcile`, ...COMMAND_STEP_RETRIES },
  );
  const publish = DBOS.registerStep(
    async (job: JobLocator) => {
      const ref = nativeJob(job);
      // The command rechecks native ACKs and current control ownership even after a lost local result.
      await runCommand(context.pool, { maintenance: true, partition: identityJobPartition(ref) }, (tx) =>
        identityEpochStore().publish(tx, ref),
      );
    },
    { name: `${workflowName}.publish`, ...COMMAND_STEP_RETRIES },
  );
  const continueWork = DBOS.registerStep(
    async (job: JobLocator, segment: number) => {
      if (!Number.isSafeInteger(segment) || segment < 1) throw new TypeError('Invalid identity workflow segment');
      const id = identityEpochWorkflowId(job, segment);
      await context.client.enqueue(
        { workflowName, workflowID: id, workflowIDReusePolicy: 'return-existing', queueName },
        job,
        segment,
      );
      return id;
    },
    { name: `${workflowName}.continue`, ...COMMAND_STEP_RETRIES },
  );
  DBOS.registerWorkflow(
    async (job: JobLocator, segment: number = 0) => {
      let previous: ReceiptLocator | null = null;
      let previousWriter: string | null = null;
      type ProducerPage = Awaited<ReturnType<typeof produce>>;
      let writerPage: ProducerPage | null = null;
      let released = false;
      for (let page = 0; page < IDENTITY_EPOCH_SEGMENT_PAGES; page++) {
        const next = await read(job);
        if (next !== 'search-canonical-index') writerPage = null;
        if (next === 'cancelled') return { nextSegment: null };
        if (next === 'published') {
          // Publication releases the reservation, bridges and Source holds through the owning admission path.
          if (!released) {
            await admission(job);
            released = true;
          }
          if ((await reclaim(job)) === 'complete') return { nextSegment: null };
          continue;
        }
        if (next === 'preparing' || next === 'cancelling') {
          await admission(job);
        } else if (next === 'publish') {
          await publish(job);
        } else {
          // Every turn reads current control. The writer independently proves the producer's exact
          // request before advancing one native page. A new segment always starts with the producer.
          const result: ProducerPage = writerPage ?? (await produce(job, next));
          if ('libraryPending' in result) break;
          if ('libraryTicket' in result) {
            const acted = await produce(job, next, result.libraryTicket);
            if ('libraryPending' in acted) break;
            if (!('libraryAdvanced' in acted)) throw invalidProgress();
            previous = null;
            continue;
          }
          if ('libraryAdvanced' in result) {
            previous = null;
            continue;
          }
          if (result.writerRequested) {
            const writer = await prepareSearchWriter(result.receipt);
            if (writer.state !== 'prepared' && writer.state !== 'progress')
              throw unavailable('Canonical Search writer preparation has no committed plan for the requested original');
            if (writer.state === 'progress') {
              if (writer.transactionId === previousWriter) throw noProgress();
              previousWriter = writer.transactionId;
              writerPage = writer.resumeRequest ? result : null;
              continue;
            }
          }
          if (previous && JSON.stringify(previous) === JSON.stringify(result.receipt)) throw noProgress();
          previous = result.receipt;
          previousWriter = null;
          writerPage = null;
          if (result.state === 'complete') await reconcile(result.receipt);
        }
      }
      // Each workflow contains at most 100 pages. Only the saved job and segment locator cross the boundary;
      // each producer rereads its native frontier. Release this queue slot before the next segment runs.
      await DBOS.sleep(IDENTITY_EPOCH_WAIT_INTERVAL_MS);
      await continueWork(job, segment + 1);
      return { nextSegment: segment + 1 };
    },
    { name: workflowName },
  );
  const domain = registeredSemanticDomain(context.pool);
  const identity = domain?.identity ?? (participants ? createIdentityCoordination(participants) : null);
  installations.set(context.pool, Object.freeze({ client: context.client, identity, read, status }));
}

/** Resume only the original saved identity. A failed immutable SDK history advances by one bounded
 * segment; each segment rereads native cursors and receipts from that same job before doing work.
 */
export const resumeIdentityEpochJob: ResumeIdentityEpochJob = async (pool, job) => {
  const input = locator(job);
  const next = await readNext(pool, job);
  if (next === 'cancelled' || (next === 'published' && !(await hasIdentityGenerationToReclaim(pool, job)))) return;
  const binding = installed(pool);
  const segment = await recoverySegment(workflowStatus(binding), input, next === 'published');
  if (segment === null) return;
  const id = identityEpochWorkflowId(input, segment);
  const options = {
    workflowName,
    workflowID: id,
    workflowIDReusePolicy: 'return-existing' as const,
    queueName,
  };
  if (segment === 0) await binding.client.enqueue(options, input);
  else await binding.client.enqueue(options, input, segment);
};

/** Wait for native job AND published control custody, never an SDK result or ordinary projection checkpoint. */
export const waitIdentityEpochPublished: WaitIdentityEpochPublished = async (pool, job) => {
  const input = locator(job);
  let segment = 0;
  for (;;) {
    const binding = installations.get(pool);
    const next = await (DBOS.isInWorkflow() && !DBOS.isInStep() && binding ? binding.read(input) : readNext(pool, job));
    if (next === 'published') return;
    if (next === 'cancelled' || next === 'cancelling')
      throw new IdentityEpochStoreError('identity_effect_stale', 'Cancelled native identity work cannot publish');
    const current = installed(pool);
    const id = identityEpochWorkflowId(input, segment);
    const status = workflowStatus(current);
    const workflow = await status(id);
    if (!workflow) throw unavailable('Native identity publication work has not been enqueued');
    if (
      workflow.status === 'ERROR' ||
      workflow.status === 'SUCCESS' ||
      workflow.status === 'CANCELLED' ||
      workflow.status === 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'
    ) {
      // Publication can commit between the preceding native read and the SDK status read (or its lost result).
      const actual = await (DBOS.isInWorkflow() && !DBOS.isInStep() ? current.read(input) : readNext(pool, job));
      if (actual === 'published') return;
      if (workflow.status === 'SUCCESS') {
        if (workflow.nextSegment !== segment + 1 || !Number.isSafeInteger(workflow.nextSegment)) throw noProgress();
        segment++;
      } else if (workflow.status === 'ERROR' || workflow.status === 'MAX_RECOVERY_ATTEMPTS_EXCEEDED') {
        // resumeIdentityEpochJob may already have created the successor after this immutable
        // terminal history. Follow it only when it exists; otherwise the caller can explicitly
        // resume the still-pending native job without resetting any native cursor or receipt.
        const successor = await status(identityEpochWorkflowId(input, segment + 1));
        if (!successor)
          throw unavailable(
            'Native identity publication workflow stopped before publication; the original job remains pending',
          );
        segment++;
      } else {
        throw unavailable(
          'Native identity publication workflow stopped before publication; the original job remains pending',
        );
      }
    }
    if (DBOS.isInStep()) throw unavailable('Identity publication must wait outside a durable step');
    if (DBOS.isInWorkflow()) await DBOS.sleep(IDENTITY_EPOCH_WAIT_INTERVAL_MS);
    else await Bun.sleep(IDENTITY_EPOCH_WAIT_INTERVAL_MS);
  }
};
