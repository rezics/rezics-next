import {
  ProofCapacityQueuedError,
  ProofCaptureMovedError,
  ProofUnavailableError,
  type ProofAuthorization,
  authorizeProof,
  authenticateProofManager,
  parseProofMetadata,
  proofFingerprint,
  preflightProof,
  productionProofProducer,
  type ProofProducer,
  nativeCheckId,
} from './verification.ts';
import { remoteCheckEnvironment } from './merge.ts';
import { defaultPolicy } from './policy.ts';
import { agentAdapter, requireOriginalProofProfile } from './agents.ts';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import {
  devProductBrief,
  assertBriefDispatchable,
  assertEnvironmentWalkAdmission,
  ENVIRONMENT_WALK_STATES,
  parseBrief,
  protectedRiskAreasForBrief,
  readRiskOwnership,
  withStabilizeTarget,
} from './briefs.ts';
import { StaleAttemptError } from './contracts.ts';
import { acquireDirectoryLease, acquireDirectoryLeaseWaiting, LeaseHeldError } from './lease.ts';
import { classifyTask, hasProfilePin, readRouting, retryFallbacks, routeTask } from './routing.ts';
import { managerWakePoolAllowed, poolAllowed } from './allowance.ts';
import { choosePoolWithFallback, PoolPolicyReloader, withRetainedHistory } from './pools.ts';
import { pace, readCodexSchedule, readRetainedPoolReadings, retainPoolReadings } from './pacing.ts';
import { readPool, withObservedExhaustion, type PoolReader } from './usage.ts';
import { applyRenderedPrompt, launch, renderWorkerPrompt, type RunningWorker } from './launch.ts';
import { awaitHostCapacity, startsFirst } from './launch-capacity.ts';
import { rebaseOnto } from './merge-train.ts';
import { completeRebaseConflictContext } from './conflict-progress.ts';
import {
  hasLiveProcessUnder,
  inspectProcessIdentity,
  processIdentity,
  runPidFilePresence,
  sameProcess,
  terminateProcessGroup,
  type ProcessIdentity,
} from './process.ts';
import { attemptSession, readMeasurement, makeRecord } from './records.ts';
import { SqliteManagerInbox } from './inbox.ts';
import { retryDrainState, type WorkerStore } from './store.ts';
import type { Attempt, Brief, Pool, Profile, Settings, Task } from './types.ts';
import { parseFrozenFiles } from './frozen.ts';
import {
  branchHead,
  commitFinishedWork as commitTaskFinishedWork,
  commitFrozenFiles,
  commitRetryLeftovers,
  ensureWorktree,
  frozenFiles,
  git,
  GitCommandError,
  initialSourceOnlyDependencyInstallCanBeSkipped,
  installWorktreeDependencies,
  prepareProofWorktree,
  prepareSharedFrozen,
  reportFrozenFormatError,
  sourceOnlyDependencyInstallCanBeSkipped,
  taskBaseBranch,
  taskBaseHead,
  type FrozenTask,
} from './task-workspace.ts';
import { webModule, WorkspaceController } from './workspace.ts';
import { captureLaunchContext } from './launch-context.ts';
import { consumeApplicableBriefProposal, recordReplacementBrief } from './durable-follow-up.ts';
import { toolIncidentRetryAllowed } from './tool-incidents.ts';
import { DependencyInstallError, dependencyInstallationMatches } from './shared-dependencies.ts';
import { BoundedProcessError } from './install-process.ts';
import { prepareInitialDispatch } from './dispatch-preparation.ts';
import {
  requireUrgentDispatch,
  setUrgentGrant,
  authenticatedManager,
  backlogManagerActor,
  applyPriorityTransition,
  criticalPriority,
  grantCriticalPriority,
  requireNormalDispatch,
  revokeCriticalPriority,
  type AuthenticatedManager,
} from './priority-authority.ts';
import type { PriorityGrant } from './types.ts';
import { reapAttemptResources } from './attempt-resources.ts';
import { resolveGoalManager } from './manager-ownership.ts';

export { git };

type BacklogProofProposal = { proposalSha256: string; sourceCommit: string; sourceTasks: string[] };
type BacklogDispatchProposal = { goal: string; markdown: string };
type DispatchProofCapture = {
  expectedIntegrationHead: string;
  backlogProposal: BacklogProofProposal;
};
type DispatchBriefOverride = { markdown: string; proofCapture?: DispatchProofCapture };

export class ReportedRetrySetupError extends Error {
  constructor(readonly failure: Error) {
    super(failure.message, { cause: failure });
  }
}

/** One operational action per shared failure signature; each attempt keeps its own complete diagnosis. */
export function reportRetryInstallFailure(
  inbox: SqliteManagerInbox,
  ownership: { manager: string; operations: string; taskId: string; attempt: number },
  error: DependencyInstallError,
): ReportedRetrySetupError {
  const cause = error.cause;
  const reason = cause instanceof BoundedProcessError && cause.timedOut ? 'timed out' : 'failed';
  const summary = `Worktree dependency setup ${reason}. Repair shared dependency admission, then retry affected tasks without replacing their worktrees. Details are in task launch-failed events.`;
  inbox.record(ownership.manager, {
    managerId: ownership.manager,
    taskId: ownership.taskId,
    kind: 'environment',
    summary,
    attempt: ownership.attempt,
  });
  // A stable summary without per-task identity uses the inbox's existing repeat fold, including across host restarts.
  inbox.deliver({ managerId: ownership.operations, kind: 'environment', summary });
  return new ReportedRetrySetupError(error);
}

/** Keep a leftover timeout with its task while folding the shared host incident into one operations action. */
export function reportRetryLeftoverFailure(
  inbox: SqliteManagerInbox,
  ownership: { manager: string; operations: string; taskId: string; attempt: number },
  step: string,
  error: unknown,
  summaryCharacters = defaultPolicy.worker.summaryCharacters,
): ReportedRetrySetupError {
  const failure = error instanceof Error ? error : new Error(String(error));
  const detail = `${failure.name}: ${failure.message}`.replace(/[\r\n]+/g, ' ');
  const diagnostic = error instanceof GitCommandError ? error.toJSON() : { message: String(error) };
  const event = {
    managerId: ownership.manager,
    taskId: ownership.taskId,
    kind: 'environment' as const,
    summary: `environment: retry setup failed during ${step}: ${detail}`.slice(0, summaryCharacters),
    attempt: ownership.attempt,
    diagnostic,
  };
  if (error instanceof GitCommandError && error.timedOut) {
    inbox.record(ownership.manager, event);
    // No task identity in this stable summary: inbox repeat folding keeps one action across tasks and host restarts.
    inbox.deliver({
      managerId: ownership.operations,
      kind: 'environment',
      summary:
        `Retained-source ${error.operation} timed out during retry preparation. ` +
        'Investigate shared host I/O pressure and restore Git responsiveness; pending retries resume through normal admission.',
    });
  } else inbox.deliver(event);
  return new ReportedRetrySetupError(failure);
}

export class PageDataSessionUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PageDataSessionUnavailableError';
  }
}

function normalizedBriefText(markdown: string): string {
  return markdown.replace(/\r\n?/g, '\n').trimEnd();
}

function briefHash(markdown: string): string {
  return createHash('sha256').update(normalizedBriefText(markdown)).digest('hex');
}

function capturedProofMarkdown(markdown: string, sourceCommit: string): string {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!match) throw new Error('backlog proof proposal has no front matter');
  const contract = Bun.YAML.parse(match[1]!);
  if (!contract || typeof contract !== 'object' || Array.isArray(contract))
    throw new Error('backlog proof proposal front matter must be an object');
  const value = contract as Record<string, unknown>;
  if (!value.proof || typeof value.proof !== 'object' || Array.isArray(value.proof))
    throw new Error('backlog proof proposal metadata unavailable');
  return `---\n${JSON.stringify(
    { ...value, proof: { ...(value.proof as Record<string, unknown>), sourceCommit } },
    null,
    2,
  )}\n---${markdown.slice(match[0].length)}`;
}

function retainBacklogProposal(
  authorization: ProofAuthorization,
  previous: ProofAuthorization | undefined,
): ProofAuthorization {
  const proposal = previous?.backlogProposal;
  const authorizedSources = authorization.originals.map((item) => item.taskId);
  if (!proposal || JSON.stringify(proposal.sourceTasks) !== JSON.stringify(authorizedSources)) return authorization;
  return { ...authorization, backlogProposal: { ...proposal, sourceTasks: [...proposal.sourceTasks] } };
}

function priorRebaseConflict(store: WorkerStore, taskId: string, attempt: number) {
  const event = store.events(taskId, attempt).findLast((candidate) => candidate.kind === 'gate-outcome');
  if (!event) return undefined;
  try {
    const body = JSON.parse(event.body) as { stage?: unknown; rebaseConflict?: unknown };
    return body.stage === 'rebase' ? completeRebaseConflictContext(body.rebaseConflict) : undefined;
  } catch {
    return undefined;
  }
}

function sameBriefText(left: string, right: string): boolean {
  return normalizedBriefText(left) === normalizedBriefText(right);
}

function recordedRunPidsGone(stateDirectory: string, taskId: string, attempt: number): boolean {
  let files: string[];
  try {
    files = readdirSync(join(stateDirectory, 'runs', taskId)).filter((name) => /^\d+\.jsonl\.pid$/.test(name));
  } catch {
    return false;
  }
  if (!files.includes(`${attempt}.jsonl.pid`)) return false;
  return files.every((file) => {
    let value: string;
    try {
      value = readFileSync(join(stateDirectory, 'runs', taskId, file), 'utf8').trim();
    } catch {
      return false;
    }
    const pid = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(pid) || pid < 1) return false;
    try {
      return inspectProcessIdentity(pid) === null;
    } catch {
      return false;
    }
  });
}

function neverLaunchedAttempt(store: WorkerStore, ref: { taskId: string; attempt: number }): boolean {
  const attempt = store.attempt(ref);
  return (
    attempt.process === null &&
    !(attempt.auxiliaryProcesses ?? []).length &&
    !store.events(ref.taskId, ref.attempt).some((event) => event.kind === 'worker-run-started') &&
    runPidFilePresence(attempt.logPath) === 'absent'
  );
}

function applyRetryPriorityTransition(
  db: WorkerStore['db'],
  task: Task,
  previousCritical: boolean,
  nextCritical: boolean,
  actor: AuthenticatedManager | null | undefined,
): boolean {
  // A corrective retry is still a manager action. A no-op priority restatement keeps the audit and grant untouched,
  // but it must be authenticated as the task owner just like a real transition. Internal non-priority reshapes may
  // omit actor; a CLI passes null when caller authentication fails and cannot use this internal seam.
  if (actor === null || (!actor && (previousCritical || nextCritical)))
    throw new Error('priority changes require an authenticated manager session');
  applyPriorityTransition(db, task, previousCritical, nextCritical, actor);
  return previousCritical !== nextCritical;
}

export class BriefContractUnchangedError extends Error {
  constructor() {
    super('The contract is unchanged.');
    this.name = 'BriefContractUnchangedError';
  }
}

function checkHasTerminalExit(worktree: string, id: string): boolean {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return false;
  const path = join(worktree, '.temp/goal/checks/results', `${id}.json`);
  try {
    const document = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    return (
      document.status === 'finished' && typeof document.exitCode === 'number' && Number.isSafeInteger(document.exitCode)
    );
  } catch {
    return false;
  }
}
function unresolvedCheckIds(task: Task, attempt: Attempt): string[] {
  return (attempt.checks ?? []).filter((id) => !checkHasTerminalExit(task.worktree, id));
}

const WAITING_CHECK_ID = /^[A-Za-z0-9_-]{1,128}$/;

function waitingCheckResultPath(worktree: string, id: string): string {
  return join(worktree, '.temp/goal/checks/results', `${id}.json`);
}

function readWaitingCheckRecord(worktree: string, id: string): Record<string, unknown> | null {
  if (!WAITING_CHECK_ID.test(id)) return null;
  try {
    const document = JSON.parse(readFileSync(waitingCheckResultPath(worktree, id), 'utf8')) as unknown;
    if (!document || typeof document !== 'object' || Array.isArray(document)) return null;
    const record = document as Record<string, unknown>;
    return record.result && typeof record.result === 'object' && !Array.isArray(record.result)
      ? (record.result as Record<string, unknown>)
      : record;
  } catch {
    return null;
  }
}

function parseRecordedRunnerIdentity(value: unknown): ProcessIdentity | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const identity = value as Record<string, unknown>;
  if (
    !Number.isSafeInteger(identity.pid) ||
    Number(identity.pid) < 1 ||
    typeof identity.start !== 'string' ||
    !/^\d+$/.test(identity.start) ||
    typeof identity.boot !== 'string' ||
    !identity.boot.length ||
    !Number.isSafeInteger(identity.group) ||
    Number(identity.group) < 1
  )
    return null;
  return { pid: Number(identity.pid), start: identity.start, boot: identity.boot, group: Number(identity.group) };
}

function waitingCheckRunnerIdentity(record: Record<string, unknown>): ProcessIdentity | null {
  if (record.runnerIdentity !== undefined) return parseRecordedRunnerIdentity(record.runnerIdentity);
  const pid = Number(record.runnerPid ?? record.runner_pid);
  if (!Number.isSafeInteger(pid) || pid < 1) return null;
  return processIdentity(pid);
}

function waitingCheckAlreadySettled(record: Record<string, unknown>): boolean {
  const status = String(record.status ?? '').toLowerCase();
  return status === 'finished' || status === 'abandoned';
}

function markWaitingCheckAbandoned(
  worktree: string,
  id: string,
  operation: 'stop' | 'cancel',
  record: Record<string, unknown>,
): void {
  writeFileSync(
    waitingCheckResultPath(worktree, id),
    JSON.stringify({
      ...record,
      id,
      status: 'abandoned',
      abandonedBy: operation,
      abandonedAt: new Date().toISOString(),
    }),
  );
}

async function terminateWaitingCheckRunners(
  worktree: string,
  checks: readonly string[],
  operation: 'stop' | 'cancel',
  graceMs: number,
  processPolicy: Parameters<typeof terminateProcessGroup>[2],
): Promise<void> {
  const localHost = hostname();
  for (const id of checks) {
    const record = readWaitingCheckRecord(worktree, id);
    if (!record || waitingCheckAlreadySettled(record)) continue;
    const host = record.runnerHost;
    if (host === undefined || host === '' || host === localHost) {
      const identity = waitingCheckRunnerIdentity(record);
      if (identity) await terminateProcessGroup(identity, graceMs, processPolicy);
    }
    markWaitingCheckAbandoned(worktree, id, operation, record);
  }
}
export type RetryOptions = {
  brief?: string;
  profile?: Profile;
  fixRound?: number;
  consulted?: boolean;
  escalation?: string;
  evidence?: string;
  consultation?: string;
  excludePools?: string[];
  conflictFiles?: string[];
  /** A backed-off retry starts no earlier than this ISO time. */
  notBefore?: string;
  /** A check-host transport retry waits only while every eligible performance host is in a probed outage. */
  awaitCheckHosts?: boolean;
  /** Start only while this is still the current attempt: a retry another process already started is not repeated. */
  expectedAttempt?: number;
  /** Start the next attempt in a new provider session, keeping the branch and worktree. */
  freshSession?: boolean;
  /** The page-data controller may resume one integrated task when its retained provider session is available. */
  pageDataRepairKey?: string;
  /** Exact compiler feedback returned from a dev landing, delivered through the retained worker session. */
  landingDiagnostic?: string;
};
/** Metadata-only first/future proof registration, including stopped/exited runs with historical reservations. */
export type ProofStartOptions = {
  expectedAttempt: number;
  brief?: string;
  /** Exact obsolete dependency edges explicitly approved for removal by this authenticated submission. */
  removeAfter?: string[];
};
export type ProofStartRegistration = {
  taskId: string;
  attempt: number;
  status: 'created' | 'waiting' | 'pending';
  reason?: string;
};
export class HeldTaskConflictError extends Error {
  constructor(readonly detail: string) {
    super(detail);
    this.name = 'HeldTaskConflictError';
  }
}
export class TaskHeldForDependenciesError extends Error {
  constructor() {
    super('task held until its dependencies merge');
    this.name = 'TaskHeldForDependenciesError';
  }
}
export class WorkerTasks {
  private readonly poolPolicies: PoolPolicyReloader;
  constructor(
    readonly settings: Settings,
    readonly store: WorkerStore,
    readonly reader: PoolReader = (pool) => readPool(pool, Date.now(), settings.policy?.provider),
    readonly launcher: typeof launch = launch,
    readonly proofProducer: ProofProducer = productionProofProducer(
      store,
      join(settings.stateDirectory, 'check-registry'),
      { ...process.env, ...remoteCheckEnvironment(settings.stateDirectory) },
    ),
  ) {
    this.poolPolicies = new PoolPolicyReloader(settings.localFile, settings.pools, (summary) => {
      new SqliteManagerInbox(store.db, settings.integration.inboxDirectory, undefined, settings.policy?.inbox).deliver({
        managerId: settings.integration.supermanager,
        kind: 'instruction',
        summary,
      });
    });
  }
  /** Use the same live pool policy and observed allowance as worker launches. */
  resolverPools() {
    const pools = this.poolPolicies.read();
    const now = Date.now();
    const readings = pools.map((pool) => withObservedExhaustion(this.reader(pool), pool, this.settings.stateDirectory));
    const spanMs = this.settings.policy?.pacing.burnSpanMs ?? defaultPolicy.pacing.burnSpanMs;
    return {
      pools,
      readings,
      now,
      spanMs,
      history: retainPoolReadings(this.settings.stateDirectory, readings, now, spanMs),
      running: this.store.runningAttemptsByPool(),
    };
  }
  /** A retained wake may use only its original configured pool, after current allowance and occupancy admission. */
  resumePool(attempt: Pick<Attempt, 'pool' | 'profile' | 'before'>): Pool | undefined {
    const current = this.resolverPools();
    const pool = current.pools.find((candidate) => candidate.name === attempt.pool);
    if (
      !pool ||
      pool.cli !== attempt.profile.cli ||
      !pool.classes.includes(attempt.profile.poolClass) ||
      (attempt.before && attempt.before.allowanceKey !== pool.allowanceKey)
    )
      return undefined;
    return poolAllowed(pool, current.readings, {
      now: current.now,
      spanMs: current.spanMs,
      history: current.history,
      policy: this.settings.policy?.provider,
      running: current.running,
    })
      ? pool
      : undefined;
  }
  /** Manager mailbox turns do not compete with worker pacing, slots or reserves. */
  managerTurnAllowed(poolName: string, engine: 'codex' | 'claude'): boolean {
    const pool = this.poolPolicies.read().find((candidate) => candidate.name === poolName);
    if (!pool || pool.cli !== engine) return false;
    return managerWakePoolAllowed(
      pool,
      readRetainedPoolReadings(this.settings.stateDirectory),
      this.settings.policy?.provider,
    );
  }
  /**
   * Ordinary `after` edges release on integration or when their producer stops/cancels. A source-required edge only
   * releases after the producer has an integrated commit and that commit is present on this task's target branch.
   * A stabilize dependency of a dev task therefore waits until stabilize has been merged into dev.
   */
  dependenciesMet(task: Pick<Task, 'brief'>, tasks?: readonly Task[]): boolean {
    const byId = tasks ? new Map(tasks.map((candidate) => [candidate.id, candidate])) : undefined;
    const branch = taskBaseBranch(this.settings, task.brief);
    const sourceRequired = new Set(task.brief.afterSource ?? []);
    return task.brief.after.every((id) => {
      const loaded = byId?.get(id);
      const dependency = loaded
        ? { state: loaded.state, target: loaded.brief.target, commit: loaded.integratedCommit ?? loaded.mergedCommit }
        : (() => {
            const value = this.store.dependency(id);
            return value && { state: value.state, target: value.target, commit: value.task_commit };
          })();
      if (sourceRequired.has(id)) {
        if (!dependency || !['integrated', 'merged'].includes(dependency.state) || !dependency.commit) return false;
        return (
          spawnSync('git', ['merge-base', '--is-ancestor', dependency.commit, `refs/heads/${branch}`], {
            cwd: this.settings.mainCheckout,
          }).status === 0
        );
      }
      if (['stopped', 'cancelled'].includes(dependency?.state ?? '')) return true;
      if (!dependency || !['integrated', 'merged'].includes(dependency.state)) return false;
      if (dependency.target === task.brief.target) return true;
      const commit = dependency.commit;
      if (!commit) return true;
      return (
        spawnSync('git', ['merge-base', '--is-ancestor', commit, `refs/heads/${branch}`], {
          cwd: this.settings.mainCheckout,
        }).status === 0
      );
    });
  }
  /** Notify each manager once when a held source-required edge points to a stopped or cancelled producer. */
  private notifyUnlandedSourceDependencies(dependencyIds: readonly string[]): void {
    const selected = new Set(dependencyIds);
    if (!selected.size) return;
    const tasks = this.store.activeTasks();
    const notices = new Map<string, { dependency: Task; managerId: string; source: string[]; advisory: string[] }>();
    for (const task of tasks) {
      if (task.state !== 'held') continue;
      for (const dependencyId of task.brief.afterSource ?? []) {
        if (!selected.has(dependencyId) || !task.brief.after.includes(dependencyId)) continue;
        const dependency = this.store.task(dependencyId);
        if (!['stopped', 'cancelled'].includes(dependency.state)) continue;
        const key = `${dependencyId}:${task.brief.manager}`;
        const notice = notices.get(key) ?? {
          dependency,
          managerId: task.brief.manager,
          source: [],
          advisory: [],
        };
        if (!notice.source.includes(task.id)) notice.source.push(task.id);
        for (const related of tasks) {
          if (
            related.state === 'held' &&
            related.brief.manager === task.brief.manager &&
            related.brief.after.includes(dependencyId) &&
            !related.brief.afterSource?.includes(dependencyId) &&
            !notice.advisory.includes(related.id)
          )
            notice.advisory.push(related.id);
        }
        notices.set(key, notice);
      }
    }
    const inbox = new SqliteManagerInbox(
      this.store.db,
      this.settings.integration.inboxDirectory,
      undefined,
      this.settings.policy?.inbox,
    );
    for (const notice of notices.values()) {
      const dependency = notice.dependency;
      const status = dependency.state === 'cancelled' ? 'cancelled' : 'stopped';
      const summary =
        `Predecessor ${dependency.id} ended ${status} without integration; source-required held task(s) ` +
        `${notice.source.join(', ')} remain held. Integrate a commit from that predecessor into each task's target ` +
        'branch, or use an authenticated reshape to remove or replace afterSource with evidence.' +
        (notice.advisory.length
          ? ` Advisory held tasks ${notice.advisory.join(', ')} retain ordinary after release behavior.`
          : '');
      this.store.notifyDroppedDependency(
        { taskId: dependency.id, attempt: dependency.currentAttempt },
        { managerId: notice.managerId, taskId: dependency.id, kind: 'instruction', summary },
        (event) => inbox.deliver(event),
      );
    }
  }
  /** A worker's acceptance runs on its worktree, so what lands is that worktree: commit what the worker left out. */
  commitFinishedWork(task: Task, attempt: number): boolean {
    return commitTaskFinishedWork(this.settings, task, attempt);
  }
  private validateBrief(
    briefFile: string,
    excludingTask?: string,
    actor?: AuthenticatedManager | null,
    urgent = false,
    override?: DispatchBriefOverride,
  ): {
    brief: ReturnType<typeof parseBrief>;
    taskClass: Task['taskClass'];
    authorization?: ProofAuthorization;
  } {
    let markdown = override?.markdown ?? readFileSync(briefFile, 'utf8');
    if (urgent)
      markdown = markdown.replace(
        /^---\r?\n([\s\S]*?)\r?\n---/,
        (_match, front: string) =>
          `---\n${JSON.stringify({ ...(Bun.YAML.parse(front) as Record<string, unknown>), urgent: true }, null, 2)}\n---`,
      );
    const brief = parseBrief(
      markdown,
      readRiskOwnership(this.settings.riskAreasFile, this.settings.policy?.brief),
      this.settings.policy?.brief,
    );
    brief.manager = resolveGoalManager(this.store.db, brief.goal, brief.manager);
    brief.lintWarnings = assertBriefDispatchable(
      markdown,
      this.settings.mainCheckout,
      this.settings.policy?.brief.bytes ?? defaultPolicy.brief.bytes,
    );
    if (excludingTask && Boolean(brief.urgent) !== Boolean(this.store.task(excludingTask).brief.urgent))
      throw new Error('urgent lane cannot change after dispatch');
    if (brief.goal === 'control-plane') {
      const outside = brief.paths.filter((path) => !path.startsWith('tools/goal/'));
      if (outside.length)
        throw new Error(
          `control-plane tasks may declare only tools/goal paths; split outside paths into a dev task: ${outside.join(', ')}`,
        );
    }
    let authorization: ProofAuthorization | undefined;
    if (brief.kind === 'verification') {
      const prior = excludingTask ? this.store.task(excludingTask).proofAuthorization : undefined;
      authorization = prior?.fingerprint === proofFingerprint(brief) ? prior : undefined;
      if (!authorization)
        authorization = retainBacklogProposal(
          authorizeProof(
            this.store,
            this.settings.mainCheckout,
            brief,
            actor === undefined ? authenticatedManager(this.store.db) : actor,
            this.settings.integration.operationsManager,
            this.settings.integrationBranch,
            override?.proofCapture,
          ),
          prior,
        );
    }
    const taskClass = classifyTask(brief);
    if (taskClass === 'mechanical') throw new Error('run mechanical commands directly without a worker');
    const known = new Set(this.store.taskIds());
    if (excludingTask) known.delete(excludingTask);
    for (const dependency of brief.after)
      if (!known.has(dependency)) throw new Error(`unknown dependency task: ${dependency}`);
    if (excludingTask)
      this.store.assertAcyclicDependencyChange(excludingTask, this.store.task(excludingTask).brief.after, brief.after);
    this.assertEnvironmentWalkAdmission(brief, excludingTask);
    return { brief, taskClass, ...(authorization ? { authorization } : {}) };
  }
  /** A reshape that changes a source-required edge needs a live owner or operations manager. */
  private assertSourceDependencyReshape(
    task: Task,
    nextBrief: Pick<Brief, 'afterSource'>,
    actor: AuthenticatedManager | null | undefined,
  ): void {
    const previous = [...new Set(task.brief.afterSource ?? [])].sort();
    const next = [...new Set(nextBrief.afterSource ?? [])].sort();
    if (previous.length === next.length && previous.every((id, index) => id === next[index])) return;
    const candidate = actor === undefined ? authenticatedManager(this.store.db) : actor;
    const live = candidate && backlogManagerActor(this.store.db, candidate.id);
    if (
      !live ||
      live.id !== candidate.id ||
      live.sessionId !== candidate.sessionId ||
      ![task.brief.manager, this.settings.integration.operationsManager].includes(live.id)
    )
      throw new Error('source-required dependency reshapes require the authenticated owning or operations manager');
  }
  private assertEnvironmentWalkAdmission(brief: Brief, excludingTask?: string): void {
    assertEnvironmentWalkAdmission(brief, this.store.tasksInStates(ENVIRONMENT_WALK_STATES), excludingTask);
  }
  private assertLocalAcceptanceCustody(task: Task, nextBrief: Brief): void {
    if (nextBrief.acceptance.placement !== 'local' || task.currentAttempt === 0) return;
    const prior = this.store.attempt({ taskId: task.id, attempt: task.currentAttempt });
    const unresolved = unresolvedCheckIds(task, prior);
    if (unresolved.length)
      throw new Error(
        `Cannot start the local acceptance retry while prior check custody is unresolved (check ${unresolved.join(', ')}): no supported worker-check teardown-intent/receipt API is available; no check was cancelled.`,
      );
  }
  private worktreeClearOfLiveProcesses(task: Task): boolean {
    return hasLiveProcessUnder(task.worktree) === false;
  }
  private neverLaunchedAbsent(task: Task, ref: { taskId: string; attempt: number }): boolean {
    const intent = this.store.attempt(ref).terminationIntent;
    if (!intent) return false;
    return (
      intent.process === null &&
      !(intent.auxiliaryProcesses ?? []).length &&
      neverLaunchedAttempt(this.store, ref) &&
      this.worktreeClearOfLiveProcesses(task)
    );
  }
  private unknownTerminationAbsent(task: Task, ref: { taskId: string; attempt: number }): boolean {
    if (this.neverLaunchedAbsent(task, ref)) return true;
    const intent = this.store.attempt(ref).terminationIntent;
    return (
      intent?.state === 'unknown' &&
      intent.processIdentity === 'unknown' &&
      intent.process === null &&
      recordedRunPidsGone(this.settings.stateDirectory, task.id, ref.attempt) &&
      this.worktreeClearOfLiveProcesses(task)
    );
  }
  private closeCurrentTermination(taskId: string, ref: { taskId: string; attempt: number }): void {
    const attempt = this.store.attempt(ref);
    const pool = this.settings.pools.find((candidate) => candidate.name === attempt.pool);
    this.store.closeTerminated(ref, pool ? this.reader(pool) : null, pool?.configDirectory, () => {
      const rechecked = this.store.task(taskId);
      return rechecked.currentAttempt === ref.attempt && this.unknownTerminationAbsent(rechecked, ref);
    });
  }
  private async settleUnknownTermination(taskId: string): Promise<void> {
    const lease = acquireDirectoryLeaseWaiting(
      join(this.settings.stateDirectory, 'leases', taskId),
      undefined,
      this.settings.policy?.leases,
    );
    let settlementLease: ReturnType<typeof acquireDirectoryLeaseWaiting> | undefined;
    try {
      const task = this.store.task(taskId);
      if (!task.currentAttempt) return;
      const ref = { taskId, attempt: task.currentAttempt };
      const attempt = this.store.attempt(ref);
      const intent = attempt.terminationIntent;
      if (!intent || intent.settledAt) return;
      const neverLaunched = intent.processIdentity === 'not-started' && intent.state !== 'complete';
      if (!neverLaunched && intent.state !== 'unknown') return;
      settlementLease = acquireDirectoryLeaseWaiting(
        `${attempt.logPath}.settle`,
        undefined,
        this.settings.policy?.leases,
      );
      const current = this.store.task(taskId);
      if (current.currentAttempt !== ref.attempt || ['integrated', 'merged'].includes(current.state)) return;
      if (!this.unknownTerminationAbsent(current, ref)) return;
      if (neverLaunched) this.store.finishTermination(ref);
      this.closeCurrentTermination(taskId, ref);
    } finally {
      settlementLease?.release();
      lease.release();
    }
  }
  setUrgentGrant(managerId: string, enabled: boolean, actor: AuthenticatedManager): void {
    setUrgentGrant(this.store.db, this.settings.integration.supermanager, managerId, enabled, actor);
  }
  dispatch(
    briefFile: string,
    actor?: AuthenticatedManager | null,
    urgent = false,
    from?: 'verifier',
    backlogProposal?: BacklogDispatchProposal,
  ): Task {
    if (!backlogProposal) return this.dispatchPrepared(briefFile, actor, urgent, from);
    const markdown = this.readBacklogProposal(briefFile, backlogProposal);
    const proposal = parseBrief(
      markdown,
      readRiskOwnership(this.settings.riskAreasFile, this.settings.policy?.brief),
      this.settings.policy?.brief,
    );
    if (proposal.kind !== 'verification') return this.dispatchPrepared(briefFile, actor, urgent, from, { markdown });
    proposal.manager = resolveGoalManager(this.store.db, proposal.goal, proposal.manager);
    authenticateProofManager(
      this.store,
      proposal.manager,
      actor === undefined ? authenticatedManager(this.store.db) : actor,
      this.settings.integration.operationsManager,
    );
    const source = parseProofMetadata(proposal.proof);
    const identity = {
      proposalSha256: createHash('sha256').update(markdown).digest('hex'),
      sourceCommit: source.sourceCommit,
      sourceTasks: [...source.sourceTasks],
    };
    const trainLease = acquireDirectoryLeaseWaiting(
      join(this.settings.stateDirectory, 'train.lease'),
      (this.settings.policy ?? defaultPolicy).leases.dispatchWaitMs,
      this.settings.policy?.leases,
    );
    try {
      for (let capture = 0; capture < 3; capture++) {
        const head = branchHead(this.settings, this.settings.integrationBranch, false);
        try {
          return this.dispatchPrepared(briefFile, actor, urgent, from, {
            markdown: capturedProofMarkdown(markdown, head),
            proofCapture: { expectedIntegrationHead: head, backlogProposal: identity },
          });
        } catch (error) {
          if (!(error instanceof ProofCaptureMovedError)) throw error;
        }
      }
      throw new ProofUnavailableError(
        'Proof registration could not capture a stable integration head after three attempts',
      );
    } finally {
      trainLease.release();
    }
  }
  private readBacklogProposal(briefFile: string, proposal: BacklogDispatchProposal): string {
    const markdown = readFileSync(briefFile, 'utf8');
    if (markdown !== proposal.markdown) throw new Error('backlog claim changed before registration');
    if (!/^[a-z][a-z0-9-]*$/.test(proposal.goal)) throw new Error('invalid declared backlog Goal');
    const expectedDirectory = resolve(join(this.settings.stateDirectory, 'backlog', proposal.goal, '.dispatching'));
    if (resolve(dirname(briefFile)) !== expectedDirectory || !lstatSync(briefFile).isFile())
      throw new Error('backlog registration requires the claimed file from its declared Goal backlog');
    return markdown;
  }
  private dispatchPrepared(
    briefFile: string,
    actor?: AuthenticatedManager | null,
    urgent = false,
    from?: 'verifier',
    override?: DispatchBriefOverride,
  ): Task {
    const {
      brief: submittedBrief,
      taskClass,
      authorization,
    } = this.validateBrief(briefFile, undefined, actor, urgent, override);
    if (submittedBrief.urgent && from !== 'verifier')
      requireUrgentDispatch(
        this.store.db,
        this.settings.integration.supermanager,
        actor === undefined ? authenticatedManager(this.store.db) : actor,
      );
    if (submittedBrief.continuation)
      throw new Error('continuation briefs must go through the backlog controller, not new-task dispatch');
    requireNormalDispatch(submittedBrief, taskClass);
    const id = crypto.randomUUID();
    const branch = `${this.settings.branchPrefix}${id}`;
    const worktree = join(this.settings.worktreeRoot, id);
    const briefPath = join(this.settings.stateDirectory, 'briefs', `${id}.md`);
    // The lease covers worktree creation, dependency install and frozen-file formatting, about a minute under load.
    // When managers dispatched together, the 30-second default failed dispatches before their tasks existed.
    const lease = acquireDirectoryLeaseWaiting(
      join(this.settings.stateDirectory, 'leases', 'dispatch'),
      (this.settings.policy ?? defaultPolicy).leases.dispatchWaitMs,
      this.settings.policy?.leases,
    );
    try {
      this.assertEnvironmentWalkAdmission(submittedBrief);
      if (
        submittedBrief.kind !== 'verification' &&
        !submittedBrief.proof &&
        !submittedBrief.continuation &&
        !submittedBrief.urgent &&
        !submittedBrief.criticalPath &&
        taskClass !== 'critical-path'
      ) {
        const existing = this.store.activeDispatchMatch(submittedBrief, taskClass);
        if (existing) return existing;
      }
      const module = webModule(submittedBrief, this.settings);
      if (module) {
        const controller = new WorkspaceController(this.settings, this.store);
        const firstUse = !this.store.db.query('SELECT module FROM module_workspaces WHERE module=?').get(module);
        const workspace = controller.open(module, taskBaseHead(this.settings, submittedBrief));
        mkdirSync(dirname(briefPath), { recursive: true });
        writeFileSync(briefPath, submittedBrief.markdown, { flag: 'wx' });
        this.store.createTask(
          submittedBrief,
          { branch: workspace.branch, worktree: workspace.worktree, briefPath, base: workspace.base },
          taskClass,
          id,
          authorization,
        );
        this.store.updateTask({ taskId: id, attempt: 0 }, (current) => {
          current.workspace = { module, taskName: basename(briefFile, '.md') };
          if (current.state === 'ready' && !this.dependenciesMet(current)) current.state = 'held';
        });
        if (firstUse && !sourceOnlyDependencyInstallCanBeSkipped(this.settings, this.store.task(id)))
          installWorktreeDependencies(workspace.worktree, this.settings);
        prepareSharedFrozen(this.settings, this.store, this.store.task(id));
        return this.store.task(id);
      }
      const brief = submittedBrief;
      const base = brief.proof?.sourceCommit ?? taskBaseHead(this.settings, brief);
      const files = parseFrozenFiles(brief.markdown, brief.paths, this.settings.policy?.brief);
      const initialInstallInput = {
        task: { brief, base, worktree, ...(authorization === undefined ? {} : { proofAuthorization: authorization }) },
        proofCapture: override?.proofCapture !== undefined,
        pendingPaths: files.map(({ path }) => path),
      };
      mkdirSync(dirname(worktree), { recursive: true });
      mkdirSync(dirname(briefPath), { recursive: true });
      const frozen = prepareInitialDispatch({
        briefPath,
        briefText: brief.markdown,
        branch,
        worktree,
        createWorktree: () =>
          git(
            this.settings.mainCheckout,
            ['worktree', 'add', '-b', branch, worktree, base],
            this.settings.policy?.merge,
          ),
        ...(brief.kind !== 'verification'
          ? {
              installDependencies: () => {
                if (!initialSourceOnlyDependencyInstallCanBeSkipped(this.settings, initialInstallInput))
                  installWorktreeDependencies(worktree, this.settings);
              },
            }
          : {}),
        freezeFiles: () => commitFrozenFiles(worktree, files, this.settings.formatCommand),
        removeWorktree: () =>
          git(this.settings.mainCheckout, ['worktree', 'remove', '--force', worktree], this.settings.policy?.merge),
        deleteBranch: () => git(this.settings.mainCheckout, ['branch', '-D', branch], this.settings.policy?.merge),
      });
      if (override?.proofCapture) {
        const observedHead = branchHead(this.settings, this.settings.integrationBranch, false);
        if (observedHead !== override.proofCapture.expectedIntegrationHead) {
          git(this.settings.mainCheckout, ['worktree', 'remove', '--force', worktree], this.settings.policy?.merge);
          git(this.settings.mainCheckout, ['branch', '-D', branch], this.settings.policy?.merge);
          rmSync(briefPath, { force: true });
          throw new ProofCaptureMovedError(override.proofCapture.expectedIntegrationHead, observedHead);
        }
      }
      const created = this.store.createTask(brief, { branch, worktree, briefPath, base }, taskClass, id, authorization);
      const held = created.state === 'ready' && brief.after.length > 0 && !this.dependenciesMet(created);
      this.store.updateTask({ taskId: id, attempt: 0 }, (current) => {
        (current as FrozenTask).frozenFiles = frozen.files.map(({ path, hash }) => ({ path, hash }));
        if (held) current.state = 'held';
      });
      reportFrozenFormatError(frozen.formatterError);
      return this.store.task(id);
    } finally {
      lease.release();
    }
  }
  /** Per-area undeclared rules preserve exclusions and overlapping ownership in the persisted landing request. */
  protectedRiskAreas(brief: { riskAreas: readonly string[] }) {
    const ownership = readRiskOwnership(this.settings.riskAreasFile, this.settings.policy?.brief);
    return protectedRiskAreasForBrief(ownership, brief.riskAreas);
  }
  /** Flattened legacy view for callers that still construct pre-snapshot queued requests. */
  protectedPaths(brief: { riskAreas: readonly string[] }): string[] {
    return this.protectedRiskAreas(brief).flatMap(({ include }) => include);
  }
  async retry(taskId: string, options: RetryOptions = {}): Promise<RunningWorker> {
    const worker = await this.retryTask(taskId, options);
    if (!worker) throw new TaskHeldForDependenciesError();
    return worker;
  }
  /** A stopped zero counter alone cannot establish that its source has never been used. */
  private assertStoppedPrelaunchEvidenceAbsent(task: Task): void {
    const refuse = (evidence: unknown): never => {
      throw new Error(
        `prelaunch amendment refuses prior or unknown execution evidence: ${JSON.stringify({
          taskId: task.id,
          attempt: task.currentAttempt,
          state: task.state,
          evidence,
        })}`,
      );
    };
    const metadata = (path: string): Record<string, unknown> => {
      try {
        if (!lstatSync(path).isFile()) return refuse(path);
        const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value)) return refuse(path);
        return value as Record<string, unknown>;
      } catch (error) {
        return refuse({ path, cause: String(error) });
      }
    };
    for (const table of ['worker_integration_plans', 'worker_worktree_cleanup'])
      if (this.store.db.query(`SELECT 1 FROM ${table} WHERE task_id=? LIMIT 1`).get(task.id)) refuse(table);
    if (
      this.store.db.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='landing_queue'").get() &&
      this.store.db.query('SELECT 1 FROM landing_queue WHERE task=? LIMIT 1').get(task.id)
    )
      refuse('landing_queue');
    const event = this.store
      .events(task.id)
      .find(
        (entry) =>
          entry.attempt !== 0 ||
          ![
            'start-requested',
            'held-task-released',
            'prelaunch-contract-amended',
            'stopped',
            'cancelled-dependency-reported',
            'cancelled-dependency-notice',
            'dropped-dependency-notice',
          ].includes(entry.kind),
      );
    if (event) refuse(event);
    if (
      this.store.db
        .query(`SELECT 1 FROM flow_events WHERE task_id=? AND
      (attempt<>0 OR stage NOT IN ('dispatch','start') OR action NOT IN ('dispatched','requested','closed')) LIMIT 1`)
        .get(task.id)
    )
      refuse('execution flow history');
    if (
      this.store.db
        .query(`SELECT 1 FROM worker_retry_intents WHERE task_id=? AND
      (attempt<>0 OR json_extract(body,'$.status') IS NOT 'pending' OR json_extract(body,'$.nextAttempt') IS NOT NULL) LIMIT 1`)
        .get(task.id)
    )
      refuse('advanced start intent');
    try {
      if (!lstatSync(task.worktree).isDirectory()) refuse(task.worktree);
    } catch (error) {
      refuse({ path: task.worktree, cause: String(error) });
    }
    for (const directory of ['runs', 'evidence']) {
      const path = join(this.settings.stateDirectory, directory, task.id);
      try {
        lstatSync(path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        refuse({ path, cause: String(error) });
      }
      refuse(path);
    }
    // Read retained metadata only. No producer import, process probe, cleanup or custody reclassification.
    const checks = join(task.worktree, '.temp/goal/checks');
    const registry = join(this.settings.stateDirectory, 'check-registry');
    for (const directory of [
      join(checks, 'runs'),
      join(checks, 'results'),
      join(checks, 'custody/proofs'),
      join(checks, 'custody/history'),
      join(checks, 'custody/receipts'),
      join(checks, 'custody/stopping'),
      join(checks, 'custody/cancelled'),
      join(checks, 'custody/remote'),
      join(checks, 'custody/ready'),
      registry,
      join(registry, 'proof-reservations'),
      join(registry, 'proof-claims'),
    ]) {
      let names: string[];
      try {
        if (!lstatSync(directory).isDirectory()) refuse(directory);
        names = readdirSync(directory);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        refuse({ path: directory, cause: String(error) });
      }
      for (const name of names!) {
        if (!name.endsWith('.json')) continue;
        const path = join(directory, name);
        let value = metadata(path);
        // A check claim aliases its token claim. Resolve that one explicit relation for owner attribution only.
        if (directory === join(registry, 'proof-claims') && name.startsWith('check-')) {
          if (typeof value.token !== 'string' || !nativeCheckId.test(value.token)) refuse(path);
          const claim = metadata(join(directory, `${(value.token as string).toLowerCase()}.json`));
          if (claim.token !== value.token || claim.checkId !== name.slice(6, -5)) refuse(path);
          value = claim;
        }
        const ownership = value.ownership as Record<string, unknown> | undefined;
        const binding = value.binding as Record<string, unknown> | undefined;
        const owners = [value.taskId, ownership?.taskId, binding?.taskId].filter(
          (id): id is string => typeof id === 'string' && id.length > 0,
        );
        // Even terminal custody is historical use; unowned or unreadable metadata stays unknown.
        if (!owners.length || owners.includes(task.id)) refuse(path);
      }
    }
  }
  /** Replace ordinary input without scheduling, restarting the current attempt or touching its checks. */
  amend(
    taskId: string,
    options: { expectedAttempt: number; brief: string; active?: boolean },
    actor?: AuthenticatedManager | null,
  ): { taskId: string; attempt: number; status: 'amended' | 'unchanged'; contractSha256: string } {
    const lease = acquireDirectoryLease(
      join(this.settings.stateDirectory, 'leases', taskId),
      this.settings.policy?.leases,
    );
    let briefPath: string | undefined;
    try {
      return this.store.write({ taskId, attempt: options.expectedAttempt }, () => {
        const task = this.store.task(taskId);
        const attempts = this.store.attempts(taskId);
        const active = options.active === true;
        const ref = { taskId, attempt: options.expectedAttempt };
        if (active) {
          const attempt = attempts.at(-1);
          if (
            options.expectedAttempt < 1 ||
            task.state !== 'running' ||
            !devProductBrief(task.brief) ||
            task.proofAuthorization ||
            task.proofRun ||
            !attempt ||
            !['pending', 'running', 'waiting', 'exited'].includes(attempt.state) ||
            attempt.terminationIntent ||
            this.store.events(taskId, task.currentAttempt).some((event) => event.kind === 'landing-requested')
          )
            throw new Error('active amendment requires a current ordinary dev task before landing');
        } else if (
          options.expectedAttempt !== 0 ||
          task.currentAttempt !== 0 ||
          !['ready', 'held', 'stopped'].includes(task.state) ||
          attempts.length ||
          task.integratedCommit ||
          task.mergedCommit ||
          task.integratedBase ||
          task.integratedCommits?.length ||
          task.proofAuthorization ||
          task.proofRun ||
          (task.state === 'held' && !task.brief.after.length) ||
          task.brief.kind === 'verification' ||
          this.store.db.query('SELECT 1 FROM worker_proof_reservations WHERE task_id=? LIMIT 1').get(taskId) ||
          this.store.db.query('SELECT 1 FROM worker_records WHERE task_id=? LIMIT 1').get(taskId)
        ) {
          const current = attempts.at(-1);
          throw new Error(
            `prelaunch amendment requires an ordinary never-started ready/held/stopped task: ${JSON.stringify({
              taskId,
              attempt: task.currentAttempt,
              state: task.state,
              attemptState: current?.state,
              process: current?.process,
              logPath: current?.logPath,
            })}`,
          );
        }
        const owner = actor === undefined ? authenticatedManager(this.store.db) : actor;
        if (!owner || ![task.brief.manager, this.settings.integration.operationsManager].includes(owner.id))
          throw new Error('prelaunch amendment requires the authenticated owning or operations manager');
        // Resolve against persisted sessions again under the write lock, including ambiguity and stale-session fences.
        const authenticated = authenticatedManager(this.store.db, {
          CODEX_THREAD_ID: owner.sessionId,
          GOAL_MANAGER: owner.id,
        });
        if (!authenticated || authenticated.id !== owner.id || authenticated.sessionId !== owner.sessionId)
          throw new Error('prelaunch amendment requires a live unambiguous authenticated manager session');
        if (!active && task.state === 'stopped') this.assertStoppedPrelaunchEvidenceAbsent(task);
        const submitted = this.validateBrief(options.brief, taskId, owner);
        if (submitted.brief.kind === 'verification')
          throw new Error('use proof registration for verification contracts');
        if (submitted.brief.goal !== task.brief.goal || submitted.brief.manager !== task.brief.manager)
          throw new Error('an amended brief must keep the same goal and manager');
        if (
          active &&
          (!devProductBrief(submitted.brief) ||
            submitted.brief.kind !== task.brief.kind ||
            submitted.brief.target !== task.brief.target ||
            submitted.brief.model !== task.brief.model ||
            submitted.brief.effort !== task.brief.effort)
        )
          throw new Error('active amendment must preserve the ordinary source, kind and model contract');
        if (task.workspace && webModule(submitted.brief, this.settings) !== task.workspace.module)
          throw new Error('amendment outside a shared module requires a new isolated task');
        if (criticalPriority(task.brief, task.taskClass) || criticalPriority(submitted.brief, submitted.taskClass))
          throw new Error('prelaunch amendment preserves ordinary priority only');
        const previousFrozen = parseFrozenFiles(task.brief.markdown, task.brief.paths, this.settings.policy?.brief);
        const nextFrozen = parseFrozenFiles(
          submitted.brief.markdown,
          submitted.brief.paths,
          this.settings.policy?.brief,
        );
        if (
          previousFrozen.length !== nextFrozen.length ||
          previousFrozen.some((file) => !nextFrozen.some((next) => next.path === file.path && next.hash === file.hash))
        )
          throw new Error('prelaunch amendment must preserve frozen acceptance files');
        const contractSha256 = briefHash(submitted.brief.markdown);
        if (sameBriefText(task.brief.markdown, submitted.brief.markdown))
          return { ...ref, status: 'unchanged', contractSha256 };
        briefPath = join(this.settings.stateDirectory, 'briefs', `${taskId}-amended-${crypto.randomUUID()}.md`);
        mkdirSync(dirname(briefPath), { recursive: true });
        writeFileSync(briefPath, submitted.brief.markdown, { flag: 'wx' });
        const acceptedPath = briefPath;
        this.store.updateTask(ref, (current) => {
          current.brief = submitted.brief;
          current.briefPath = acceptedPath;
          current.taskClass = submitted.taskClass;
          if (!active) current.state = this.dependenciesMet(current) ? 'ready' : 'held';
        });
        this.store.event(ref, active ? 'active-contract-amended' : 'prelaunch-contract-amended', {
          actor: owner,
          ...(task.state === 'stopped' ? { previousState: task.state } : {}),
          previous: { path: task.briefPath, sha256: briefHash(task.brief.markdown), markdown: task.brief.markdown },
          current: { path: acceptedPath, sha256: contractSha256, markdown: submitted.brief.markdown },
        });
        return { ...ref, status: 'amended', contractSha256 };
      });
    } catch (error) {
      if (briefPath) rmSync(briefPath, { force: true });
      if (error instanceof StaleAttemptError && !options.active) {
        const current = this.store.task(taskId);
        const attempt = this.store.attempts(taskId).at(-1);
        throw new Error(
          `prelaunch amendment refused stale/current generation: ${JSON.stringify({
            taskId,
            expectedAttempt: options.expectedAttempt,
            attempt: current.currentAttempt,
            state: current.state,
            attemptState: attempt?.state,
            process: attempt?.process,
            logPath: attempt?.logPath,
          })}`,
        );
      }
      throw error;
    } finally {
      lease.release();
    }
  }
  /** Authenticated reconciliation; preserves every native identity and raw historical fact. */
  releaseProof(
    taskId: string,
    expectedAttempt: number,
    actor?: AuthenticatedManager | null,
  ): {
    taskId: string;
    attempt: number;
    status: 'released';
    checks: string[];
  } {
    const lease = acquireDirectoryLease(
      join(this.settings.stateDirectory, 'leases', taskId),
      this.settings.policy?.leases,
    );
    try {
      const task = this.store.task(taskId);
      if (!Number.isSafeInteger(expectedAttempt) || expectedAttempt < 1 || task.currentAttempt !== expectedAttempt)
        throw new StaleAttemptError({ taskId, attempt: expectedAttempt }, task.currentAttempt);
      authenticateProofManager(
        this.store,
        task.brief.manager,
        actor === undefined ? authenticatedManager(this.store.db) : actor,
        this.settings.integration.operationsManager,
      );
      const checks = this.store.releaseExitedProofReservations({ taskId, attempt: expectedAttempt }, true);
      return { taskId, attempt: expectedAttempt, status: 'released', checks };
    } finally {
      lease.release();
    }
  }
  /** Authenticate a SAME-ID first/future proof start, retaining prior incarnations; never launches anything. */
  queueProofStart(
    taskId: string,
    options: ProofStartOptions,
    actor?: AuthenticatedManager | null,
  ): ProofStartRegistration {
    const lease = acquireDirectoryLease(
      join(this.settings.stateDirectory, 'leases', taskId),
      this.settings.policy?.leases,
    );
    let briefPath: string | undefined;
    try {
      const task = this.store.task(taskId);
      const ref = { taskId, attempt: options.expectedAttempt };
      if (
        !Number.isSafeInteger(options.expectedAttempt) ||
        options.expectedAttempt < 0 ||
        task.currentAttempt !== options.expectedAttempt
      )
        throw new StaleAttemptError(ref, task.currentAttempt);
      const submitted = options.brief === undefined ? undefined : this.validateBrief(options.brief, taskId, actor);
      const nextBrief = submitted?.brief ?? task.brief;
      if (nextBrief.kind !== 'verification')
        throw new Error('first-start receiving requires a typed verification brief');
      this.store.assertProofRegistration(ref, nextBrief);
      this.store.assertProofFirstStart(ref, nextBrief);
      const removed = task.brief.after.filter((id) => !nextBrief.after.includes(id));
      const approved = options.removeAfter ?? [];
      if (
        new Set(approved).size !== approved.length ||
        removed.length !== approved.length ||
        approved.some((id) => !removed.includes(id))
      )
        throw new Error('removed after lanes must exactly match explicit removeAfter approval');
      const authorization = retainBacklogProposal(
        authorizeProof(
          this.store,
          this.settings.mainCheckout,
          nextBrief,
          actor === undefined ? authenticatedManager(this.store.db) : actor,
          this.settings.integration.operationsManager,
          this.settings.integrationBranch,
        ),
        task.proofAuthorization,
      );
      const missing = preflightProof(this.settings.mainCheckout, nextBrief, this.settings.policy?.proof);
      if (missing.length)
        throw new ProofUnavailableError(`Proof pending/unavailable: captured inputs missing: ${missing.join(', ')}`);
      if (submitted) {
        briefPath = join(this.settings.stateDirectory, 'briefs', `${taskId}-registered-${crypto.randomUUID()}.md`);
        mkdirSync(dirname(briefPath), { recursive: true });
        writeFileSync(briefPath, nextBrief.markdown, { flag: 'wx' });
      }
      this.store.updateHeldRetryTask(ref, (current) => {
        this.store.assertProofRegistration(ref, nextBrief);
        this.store.assertProofFirstStart(ref, nextBrief);
        const previousCritical = criticalPriority(current.brief, current.taskClass);
        current.brief = nextBrief;
        if (briefPath) current.briefPath = briefPath;
        current.taskClass = classifyTask(nextBrief);
        current.proofAuthorization = authorization;
        if (proofFingerprint(task.brief) !== proofFingerprint(nextBrief))
          current.pendingBriefChange = {
            previousBriefHash: current.pendingBriefChange?.previousBriefHash ?? briefHash(task.brief.markdown),
            newBriefHash: briefHash(nextBrief.markdown),
          };
        this.applyRetryPriority(current, previousCritical, actor, authorization);
        current.state = this.dependenciesMet(current) ? 'ready' : 'held';
        this.store.saveRetryIntent(ref, {});
      });
      briefPath = undefined; // The committed registration owns this immutable file.
      if (!this.dependenciesMet({ brief: nextBrief }))
        return { taskId, attempt: ref.attempt, status: 'waiting', reason: 'Dependencies pending' };
      if (!this.store.proofCapacityAvailable(nextBrief.goal, taskId))
        return {
          taskId,
          attempt: ref.attempt,
          status: 'waiting',
          reason: this.store.proofCapacityReason(nextBrief.goal, taskId),
        };
      return { taskId, attempt: ref.attempt, status: 'created' };
    } catch (error) {
      if (briefPath) rmSync(briefPath, { force: true });
      throw error;
    } finally {
      lease.release();
    }
  }
  /** Whether retrying this task, with an optional replacement brief, is product work on the integration branch. */
  devProductRetry(taskId: string, briefFile?: string): boolean {
    const current = this.store.task(taskId).brief;
    const next =
      briefFile === undefined
        ? current
        : parseBrief(
            readFileSync(briefFile, 'utf8'),
            readRiskOwnership(this.settings.riskAreasFile, this.settings.policy?.brief),
            this.settings.policy?.brief,
          );
    return devProductBrief(current) && devProductBrief(next);
  }
  /** Persist an explicit retry for the host to start on its next recovery sweep. */
  queueRetry(
    taskId: string,
    options: RetryOptions = {},
    actor: AuthenticatedManager | null | undefined = undefined,
  ): void {
    const initial = this.store.task(taskId);
    const expectedAttempt = options.expectedAttempt ?? initial.currentAttempt;
    if (initial.currentAttempt !== expectedAttempt)
      throw new StaleAttemptError({ taskId, attempt: expectedAttempt }, initial.currentAttempt);
    if (options.brief) {
      const submitted = this.validateBrief(options.brief, taskId, actor).brief;
      if (submitted.goal !== initial.brief.goal || submitted.manager !== initial.brief.manager)
        throw new Error('a reshaped brief must keep the same goal and manager');
      this.assertSourceDependencyReshape(initial, submitted, actor);
      this.store.db
        .transaction(() => {
          const current = this.store.task(taskId);
          if (current.currentAttempt !== expectedAttempt)
            throw new StaleAttemptError({ taskId, attempt: expectedAttempt }, current.currentAttempt);
          recordReplacementBrief(this.store, current, submitted.markdown, expectedAttempt);
        })
        .immediate();
    }
    const lease = acquireDirectoryLease(
      join(this.settings.stateDirectory, 'leases', taskId),
      this.settings.policy?.leases,
    );
    try {
      const task = this.store.task(taskId);
      if (task.currentAttempt !== expectedAttempt)
        throw new StaleAttemptError({ taskId, attempt: expectedAttempt }, task.currentAttempt);
      this.queueRetryLeased(taskId, { ...options, expectedAttempt }, actor);
    } finally {
      lease.release();
    }
  }
  /** Queue one owner-authenticated backlog continuation under the same lease used by ordinary retries. */
  queueBacklogContinuation(
    taskId: string,
    goal: string,
    expectedAttempt: number,
    briefFile: string,
    actor: AuthenticatedManager,
  ): void {
    const lease = acquireDirectoryLease(
      join(this.settings.stateDirectory, 'leases', taskId),
      this.settings.policy?.leases,
    );
    try {
      const task = this.store.task(taskId);
      if (task.currentAttempt !== expectedAttempt)
        throw new StaleAttemptError({ taskId, attempt: expectedAttempt }, task.currentAttempt);
      if (task.brief.goal !== goal) throw new Error(`task ${taskId} belongs to Goal ${task.brief.goal}, not ${goal}`);
      if (actor.id !== task.brief.manager)
        throw new Error(`only task manager ${task.brief.manager} may continue ${taskId}`);
      if (task.state === 'cancelled') throw new Error(`task ${taskId} is cancelled; dispatch a new brief instead`);
      if (task.currentAttempt < 1) throw new Error(`task ${taskId} has no existing attempt to continue`);
      if (task.state === 'running' || task.state === 'landing')
        throw new Error(`task ${taskId} is already live; wait for attempt ${expectedAttempt} to stop`);

      const { brief: nextBrief } = this.validateBrief(briefFile, taskId, actor);
      if (nextBrief.goal !== goal || nextBrief.manager !== task.brief.manager)
        throw new Error(`continuation must keep Goal ${goal} and manager ${task.brief.manager}`);
      const ref = { taskId, attempt: expectedAttempt };
      const attempt = this.store.attempt(ref);
      if (attempt.state === 'cancelled') throw new Error(`attempt ${expectedAttempt} for ${taskId} is cancelled`);
      if (
        ['pending', 'running', 'waiting'].includes(attempt.state) ||
        [attempt.process, attempt.driver, ...(attempt.auxiliaryProcesses ?? [])].some(
          (identity) => identity && sameProcess(identity),
        )
      )
        throw new Error(`attempt ${expectedAttempt} for ${taskId} is still live; wait for it to stop`);

      const pending = this.store.retryIntent(ref);
      if (pending?.status === 'pending') {
        if (['ready', 'held', 'stopped'].includes(task.state) && task.brief.markdown === nextBrief.markdown) return;
        throw new Error(`a different retry is already pending for ${taskId}; wait for it to start or settle`);
      }
      if (task.state === 'held' && task.pendingBriefChange?.newBriefHash === briefHash(nextBrief.markdown)) return;
      if (!['stopped', 'held'].includes(task.state))
        throw new Error(`task ${taskId} is ${task.state}; continue it after its current work stops`);
      if (!['exited', 'stopped'].includes(attempt.state))
        throw new Error(`attempt ${expectedAttempt} for ${taskId} is ${attempt.state}; wait for it to stop`);
      this.queueRetryLeased(taskId, { expectedAttempt, brief: briefFile }, actor);
    } finally {
      lease.release();
    }
  }
  private queueRetryLeased(taskId: string, options: RetryOptions, actor?: AuthenticatedManager | null): void {
    const task = this.store.task(taskId);
    if (options.expectedAttempt !== undefined && task.currentAttempt !== options.expectedAttempt)
      throw new StaleAttemptError({ taskId, attempt: options.expectedAttempt }, task.currentAttempt);
    const ref = { taskId, attempt: task.currentAttempt };
    if (ref.attempt && retryDrainState(this.store.attempt(ref)))
      throw new Error('a retry is already draining this attempt');
    if (!['ready', 'running', 'landing', 'stopped', 'held'].includes(task.state))
      throw new Error(`cannot retry ${task.state} task`);
    const nextBrief = options.brief === undefined ? task.brief : this.validateBrief(options.brief, taskId, actor).brief;
    this.assertSourceDependencyReshape(task, nextBrief, actor);
    // Product work on the integration branch retries at any generation, including one that never started.
    const devProduct = devProductBrief(task.brief) && devProductBrief(nextBrief);
    if (!task.currentAttempt && !devProduct)
      throw new Error('cannot queue a retry before the first attempt; use queueProofStart');
    if (task.brief.kind === 'verification' && nextBrief.kind !== 'verification')
      throw new Error('registered proof contracts cannot become product retries');
    let authorization: ProofAuthorization | undefined;
    if (nextBrief.kind === 'verification') {
      this.store.assertProofRegistration({ taskId, attempt: task.currentAttempt }, nextBrief);
      authorization = retainBacklogProposal(
        authorizeProof(
          this.store,
          this.settings.mainCheckout,
          nextBrief,
          actor === undefined ? authenticatedManager(this.store.db) : actor,
          this.settings.integration.operationsManager,
          this.settings.integrationBranch,
        ),
        task.proofAuthorization,
      );
      const missing = preflightProof(this.settings.mainCheckout, nextBrief, this.settings.policy?.proof);
      if (missing.length)
        throw new ProofUnavailableError(`Proof pending/unavailable: captured inputs missing: ${missing.join(', ')}`);
    }
    this.assertLocalAcceptanceCustody(task, nextBrief);
    const pendingIntent = this.store.retryIntent(ref);
    const freshSessionOnly =
      options.freshSession === true &&
      options.brief === undefined &&
      Object.keys(options).every((key) => key === 'freshSession' || key === 'expectedAttempt');
    if (freshSessionOnly && pendingIntent?.status === 'pending') {
      // Preserve the pending intent's order and options; the retry runner consumes this flag at launch.
      this.store.updateRetryIntent(ref, (intent) => {
        intent.options.freshSession = true;
      });
      return;
    }
    const incidentHeld = !toolIncidentRetryAllowed(this.store, ref);
    // A held task's brief can change while its retry waits for dependencies: refusing it made managers cancel held
    // tasks and lose their branches. The pending retry then starts the amended brief.
    // A product retry still waiting to start takes an amended brief; the pending retry then starts that brief.
    const amendPending =
      (devProduct && options.brief !== undefined) ||
      (options.freshSession === true && pendingIntent?.status === 'pending');
    if (task.state !== 'held' && !amendPending && !incidentHeld && this.store.retryIntent(ref)?.status === 'pending')
      throw new Error('a retry is already pending');
    if (task.state === 'held') {
      const reshaped = options.brief === undefined ? undefined : this.validateBrief(options.brief, taskId, actor);
      if (!reshaped) throw new Error('a held task can only be retried with --brief');
      if (reshaped.brief.goal !== task.brief.goal || reshaped.brief.manager !== task.brief.manager)
        throw new Error('a reshaped brief must keep the same goal and manager');
      if (sameBriefText(reshaped.brief.markdown, task.brief.markdown)) throw new BriefContractUnchangedError();
      recordReplacementBrief(this.store, task, reshaped.brief.markdown, options.expectedAttempt ?? task.currentAttempt);
      const briefPath = join(this.settings.stateDirectory, 'briefs', `${taskId}-queued-${crypto.randomUUID()}.md`);
      mkdirSync(dirname(briefPath), { recursive: true });
      writeFileSync(briefPath, reshaped.brief.markdown, { flag: 'wx' });
      let priorityChanged = false;
      try {
        this.store.updateHeldRetryTask(
          ref,
          (current) => {
            if (authorization) {
              this.store.assertProofRegistration(ref, nextBrief);
              current.proofAuthorization = authorization;
            }
            const previousCritical = criticalPriority(current.brief, current.taskClass);
            current.brief = reshaped.brief;
            current.briefPath = briefPath;
            current.taskClass = reshaped.taskClass;
            if (options.freshSession) current.freshSession = true;
            priorityChanged = this.applyRetryPriority(current, previousCritical, actor, authorization);
            current.state = 'held';
            current.pendingBriefChange = {
              previousBriefHash: current.pendingBriefChange?.previousBriefHash ?? briefHash(task.brief.markdown),
              newBriefHash: briefHash(reshaped.brief.markdown),
            };
            // With no remaining `after` edge the host has no dependency-release start path. Retain an explicit
            // retry instead, still held until any live worker settles and the host releases this generation.
            if (!current.brief.after.length || authorization) {
              const intent = this.store.retryIntent(ref);
              if (intent) {
                this.store.updateRetryIntent(ref, (value) => {
                  value.status = 'pending';
                  delete value.nextAttempt;
                  if (options.freshSession && pendingIntent?.status === 'pending') value.options.freshSession = true;
                });
              } else {
                const retryOptions = { ...options };
                delete retryOptions.brief;
                delete retryOptions.expectedAttempt;
                delete retryOptions.freshSession;
                this.store.saveRetryIntent(ref, retryOptions);
              }
            }
          },
          { reshapeHeld: true },
        );
      } catch (error) {
        rmSync(briefPath, { force: true });
        throw error;
      }
      if (priorityChanged && nextBrief.kind !== 'verification') this.writeTaskPriority(this.store.task(taskId));
      return;
    }
    const reshaped = options.brief === undefined ? undefined : this.validateBrief(options.brief, taskId, actor);
    if (reshaped && (reshaped.brief.goal !== task.brief.goal || reshaped.brief.manager !== task.brief.manager))
      throw new Error('a reshaped brief must keep the same goal and manager');
    if (reshaped && sameBriefText(reshaped.brief.markdown, task.brief.markdown))
      throw new BriefContractUnchangedError();
    if (reshaped)
      recordReplacementBrief(this.store, task, reshaped.brief.markdown, options.expectedAttempt ?? task.currentAttempt);
    const briefPath = reshaped
      ? join(this.settings.stateDirectory, 'briefs', `${taskId}-queued-${crypto.randomUUID()}.md`)
      : undefined;
    if (reshaped && briefPath) {
      mkdirSync(dirname(briefPath), { recursive: true });
      writeFileSync(briefPath, reshaped.brief.markdown, { flag: 'wx' });
    }
    const retryOptions = { ...options };
    delete retryOptions.brief;
    delete retryOptions.expectedAttempt;
    if (pendingIntent?.status !== 'pending') delete retryOptions.freshSession;
    let priorityChanged = false;
    try {
      this.store.recordExplicitRetry(
        ref,
        (current) => {
          if (authorization) {
            this.store.assertProofRegistration(ref, nextBrief);
            current.proofAuthorization = authorization;
          }
          if (!['ready', 'running', 'landing', 'stopped'].includes(current.state))
            throw new Error(`cannot retry ${current.state} task`);
          if (options.freshSession) current.freshSession = true;
          if (reshaped) {
            const previousCritical = criticalPriority(current.brief, current.taskClass);
            current.brief = reshaped.brief;
            current.briefPath = briefPath!;
            current.taskClass = reshaped.taskClass;
            priorityChanged = this.applyRetryPriority(current, previousCritical, actor, authorization);
            current.pendingBriefChange = {
              previousBriefHash: current.pendingBriefChange?.previousBriefHash ?? briefHash(task.brief.markdown),
              newBriefHash: briefHash(reshaped.brief.markdown),
            };
            if (!this.dependenciesMet({ brief: current.brief })) current.state = 'held';
            else current.state = 'ready';
          } else if (current.state === 'stopped') current.state = 'ready';
        },
        retryOptions,
        { amendPending: amendPending || incidentHeld },
      );
    } catch (error) {
      if (briefPath) rmSync(briefPath, { force: true });
      throw error;
    }
    if (priorityChanged && nextBrief.kind !== 'verification') this.writeTaskPriority(this.store.task(taskId));
  }
  /** A real proof permit also authorizes its required ordinary priority, including an operations conversion. */
  private applyRetryPriority(
    task: Task,
    previousCritical: boolean,
    actor: AuthenticatedManager | null | undefined,
    authorization?: ProofAuthorization,
  ): boolean {
    if (!authorization) {
      if (
        actor &&
        actor.id === this.settings.integration.operationsManager &&
        !previousCritical &&
        !criticalPriority(task.brief, task.taskClass) &&
        task.brief.kind !== 'verification'
      ) {
        const live = backlogManagerActor(this.store.db, actor.id);
        if (!live || live.id !== actor.id || live.sessionId !== actor.sessionId)
          throw new Error('priority changes require an authenticated manager session');
        return false; // Normal-to-normal operations repair changes neither priority history nor grants.
      }
      return applyRetryPriorityTransition(
        this.store.db,
        task,
        previousCritical,
        criticalPriority(task.brief, task.taskClass),
        actor,
      );
    }
    if (criticalPriority(task.brief, task.taskClass)) throw new Error('proof tasks are ordinary priority only');
    if (!previousCritical) return false;
    task.priorityHistory ??= [];
    task.priorityHistory.push({
      value: 'normal',
      setter: authorization.manager,
      grantor: null,
      at: new Date().toISOString(),
      provenance: { kind: 'manager-session', sessionId: authorization.sessionId },
    });
    return true;
  }
  setPriority(
    taskId: string,
    priority: 'critical' | 'normal',
    actor: AuthenticatedManager | null | undefined = undefined,
  ): Task {
    const task = this.store.task(taskId);
    const nextCritical = priority === 'critical';
    if (task.brief.kind === 'verification' && nextCritical) throw new Error('proof tasks are ordinary priority only');
    const updated = this.store.updatePriorityMetadata({ taskId, attempt: task.currentAttempt }, (current) => {
      applyPriorityTransition(
        this.store.db,
        current,
        criticalPriority(current.brief, current.taskClass),
        nextCritical,
        actor,
      );
    });
    this.writeTaskPriority(updated);
    return updated;
  }
  grantPriority(taskId: string, actor: AuthenticatedManager): PriorityGrant {
    const task = this.store.task(taskId);
    let grant!: PriorityGrant;
    this.store.updatePriorityMetadata({ taskId, attempt: task.currentAttempt }, (current) => {
      grant = grantCriticalPriority(this.store.db, current, actor);
    });
    return grant;
  }
  revokePriority(taskId: string, grantId: string, actor: AuthenticatedManager): PriorityGrant {
    const task = this.store.task(taskId);
    let grant!: PriorityGrant;
    this.store.updatePriorityMetadata({ taskId, attempt: task.currentAttempt }, (current) => {
      grant = revokeCriticalPriority(current, grantId, actor);
    });
    return grant;
  }
  private writeTaskPriority(task: Task): void {
    const path = join(task.worktree, '.temp', 'goal', 'task-priority');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, task.brief.criticalPath ? 'critical\n' : 'normal\n');
  }
  private async prepareRetryWorktree(task: Task, options?: RetryOptions, kind = task.brief.kind): Promise<Task> {
    const { expectedAttempt: _expectedAttempt, pageDataRepairKey, ...startOptions } = options ?? {};
    this.store.beginRetryDrain(
      { taskId: task.id, attempt: task.currentAttempt },
      options && !pageDataRepairKey ? startOptions : undefined,
      Boolean(pageDataRepairKey),
    );
    // A retry owns the worktree only after every earlier worker group has settled.
    for (const previous of this.store
      .attempts(task.id)
      .filter((attempt) => attempt.attempt <= task.currentAttempt && !attempt.supersededFinalized)) {
      await terminateProcessGroup(previous.process, this.settings.terminationGraceMs, this.settings.policy?.process);
      for (const process of previous.auxiliaryProcesses)
        await terminateProcessGroup(process, this.settings.terminationGraceMs, this.settings.policy?.process);
    }
    task = ensureWorktree(this.settings, this.store, task, Boolean(pageDataRepairKey));
    if (!task.workspace && kind !== 'verification') this.prepareRetryLeftovers(task, task.currentAttempt);
    return task;
  }
  private prepareRetryLeftovers(task: Task, attempt: number): void {
    try {
      commitRetryLeftovers(this.settings, task, attempt);
    } catch (error) {
      const step = 'checking worktree leftovers';
      const diagnostic = error instanceof GitCommandError ? error.toJSON() : { message: String(error) };
      this.store.recordRetrySetupFailure(
        { taskId: task.id, attempt: task.currentAttempt },
        {
          step,
          diagnostic,
          error: String(error),
        },
      );
      const inbox = new SqliteManagerInbox(
        this.store.db,
        this.settings.integration.inboxDirectory,
        undefined,
        this.settings.policy?.inbox,
      );
      throw reportRetryLeftoverFailure(
        inbox,
        {
          manager: task.brief.manager,
          operations: this.settings.integration.operationsManager ?? this.settings.integration.supermanager,
          taskId: task.id,
          attempt: task.currentAttempt,
        },
        step,
        error,
        (this.settings.policy ?? defaultPolicy).worker.summaryCharacters,
      );
    }
  }
  async retryHeld(taskId: string): Promise<RunningWorker> {
    const task = this.store.task(taskId);
    const releaseCapacity = await awaitHostCapacity(
      this.store,
      this.settings.stateDirectory,
      startsFirst(task),
      taskId,
      task.currentAttempt + 1,
      {
        policy: this.settings.policy?.capacity,
        urgent: task.brief.urgent,
        goal: task.brief.goal,
        goalMaxInFlight: this.settings.policy?.goalMaxInFlight ?? defaultPolicy.goalMaxInFlight,
        excludeTaskId: task.id,
      },
    );
    try {
      // Several sweeps can find the same released task; the one holding its lease rebases, installs and launches, and
      // the others get LeaseHeldError instead of running git and bun in the same worktree at once.
      const lease = acquireDirectoryLease(
        join(this.settings.stateDirectory, 'leases', taskId),
        this.settings.policy?.leases,
      );
      try {
        // Another process may have started it while this one waited for capacity.
        if (this.store.task(taskId).state !== 'ready') throw new LeaseHeldError(`Task already started: ${taskId}`);
        return await this.startReleasedTask(taskId);
      } finally {
        lease.release();
      }
    } finally {
      releaseCapacity();
    }
  }
  private async startReleasedTask(taskId: string): Promise<RunningWorker> {
    let task = this.store.task(taskId);
    // A generation-zero owner may remove the last dependency while this first start waits for capacity.
    if (task.state === 'ready' && !task.currentAttempt && !task.brief.after.length) {
      const worker = await this.retryTask(taskId, {}, true);
      if (!worker) throw new Error('released task was unexpectedly held again');
      return worker;
    }
    if (task.state !== 'ready' || !task.brief.after.length) throw new Error('only a released held task can be started');
    if (task.workspace || task.brief.kind === 'verification') {
      const worker = await this.retryTask(taskId, {}, true);
      if (!worker) throw new Error('released task was unexpectedly held again');
      return worker;
    }
    task = await this.prepareRetryWorktree(task);
    const integration = taskBaseHead(this.settings, task.brief);
    const commits = Number(
      git(task.worktree, ['rev-list', '--count', `${task.base}..HEAD`], this.settings.policy?.merge),
    );
    const branch = git(task.worktree, ['branch', '--show-current'], this.settings.policy?.merge);
    if (branch !== task.branch)
      throw new Error(`held task worktree is on ${branch || 'detached HEAD'}, expected ${task.branch}`);
    if (commits > 0) {
      const common = git(task.worktree, ['merge-base', task.base, integration], this.settings.policy?.merge);
      const branchName = `${taskBaseBranch(this.settings, task.brief)} branch`;
      if (common !== task.base)
        throw new HeldTaskConflictError(`held task base is not an ancestor of the current ${branchName}`);
      const currentAttempt = task.currentAttempt ? this.store.attempt({ taskId, attempt: task.currentAttempt }) : null;
      const logPath =
        currentAttempt?.logPath ?? join(this.settings.stateDirectory, 'runs', taskId, 'release-rebase.log');
      mkdirSync(dirname(logPath), { recursive: true });
      try {
        rebaseOnto(
          task.worktree,
          integration,
          task.base,
          `${logPath}.rebase`,
          this.settings.derivedFiles,
          task.brief.paths,
          this.settings.policy?.brief,
          this.settings.policy?.merge,
        );
      } catch (error) {
        const conflicts = git(
          task.worktree,
          ['diff', '--name-only', '--diff-filter=U', '-z'],
          this.settings.policy?.merge,
        )
          .split('\0')
          .filter(Boolean);
        if (!conflicts.length) throw error;
        git(task.worktree, ['rebase', '--abort'], this.settings.policy?.merge);
        const worker = await this.retryTask(
          taskId,
          { escalation: 'rebase-conflict', conflictFiles: conflicts },
          true,
          true,
        );
        if (!worker) throw new Error('released task was unexpectedly held again');
        return worker;
      }
    } else git(task.worktree, ['reset', '--hard', integration], this.settings.policy?.merge);
    if (task.currentAttempt) {
      task = this.store.updateHeldRetryTask(
        { taskId, attempt: task.currentAttempt },
        (current) => {
          current.base = integration;
        },
        { abandonPending: true },
      );
    } else {
      task = this.store.updateTask({ taskId, attempt: 0 }, (current) => {
        current.base = integration;
      });
    }
    const worker = await this.retryTask(taskId, {}, true, true);
    if (!worker) throw new Error('released task was unexpectedly held again');
    return worker;
  }
  /** Whether a retry only records a held contract: it needs no worker, so it never waits for host capacity. */
  /** Whether a retry can skip the capacity wait (it only holds, or replaces a running worker) and whether it goes first. */
  private retryPlan(taskId: string, options: RetryOptions): { hold: boolean; first: boolean } {
    try {
      const task = this.store.task(taskId);
      const reshaped = options.brief === undefined ? undefined : this.validateBrief(options.brief, taskId);
      // Persist a held task's amendment under its lease before any capacity wait.
      if (task.state === 'held' && reshaped) return { hold: true, first: startsFirst(task) };
      if (task.currentAttempt > 0 && reshaped && sameBriefText(reshaped.brief.markdown, task.brief.markdown))
        return { hold: true, first: startsFirst(task) };
      const next = { ...task, brief: reshaped?.brief ?? task.brief, taskClass: reshaped?.taskClass ?? task.taskClass };
      // Any retry waits for unmet dependencies: a stopped or ready task retried while its dependency was still landing
      // started against code it needs (commerce a65, 2026-10-29). A running attempt is replaced, not held.
      const attempt = task.currentAttempt ? this.store.attempt({ taskId, attempt: task.currentAttempt }) : undefined;
      const running = (retryDrainState(attempt) ?? attempt?.state) === 'running';
      const hold = !running && !this.dependenciesMet({ brief: next.brief });
      // Replacing a running worker adds none, so it never waits behind the worker it replaces.
      return { hold: hold || running, first: startsFirst(next) };
    } catch {
      // The retry itself reports the error under the task's lease.
      return { hold: false, first: startsFirst(this.store.task(taskId)) };
    }
  }
  /** Keep the authorized snapshot when ordinary integration advances while a proof is queued. */
  private assertProofCaptureReachable(task: Task): void {
    const source = task.brief.proof!.sourceCommit;
    const head = branchHead(this.settings, this.settings.integrationBranch, false);
    if (head === source) return;
    try {
      git(this.settings.mainCheckout, ['merge-base', '--is-ancestor', source, head], this.settings.policy?.merge);
    } catch {
      throw new ProofUnavailableError(
        `Proof pending/unavailable: registered snapshot ${source} is no longer an ancestor of ${head}; register current integration with retry ${task.id} --proof-start --expected-attempt ${task.currentAttempt} --brief <fresh-brief>`,
      );
    }
  }
  /** Require an authenticated capture and its original inputs before creating a proof attempt. */
  assertProofStart(task: Task): void {
    if (task.brief.kind !== 'verification') return;
    if (!task.brief.proof || task.proofAuthorization?.fingerprint !== proofFingerprint(task.brief))
      throw new ProofUnavailableError('Proof pending/unavailable: authenticated registration required');
    this.assertProofCaptureReachable(task);
    if (
      spawnSync('git', ['cat-file', '-e', `${task.brief.proof.sourceCommit}:scripts/worker-check.ts`], {
        cwd: this.settings.mainCheckout,
        stdio: 'ignore',
      }).status !== 0
    )
      throw new ProofUnavailableError(
        'Proof pending/unavailable: captured ordinary scripts/worker-check.ts is missing',
      );
    const missing = preflightProof(this.settings.mainCheckout, task.brief, this.settings.policy?.proof);
    if (missing.length)
      throw new ProofUnavailableError(`Proof pending/unavailable: captured inputs missing: ${missing.join(', ')}`);
  }
  async refreshProofAdmission(task: Task): Promise<void> {
    if (task.brief.kind !== 'verification') return;
    if (
      task.currentAttempt &&
      ['stopped', 'exited', 'cancelled', 'superseded'].includes(
        this.store.attempt({ taskId: task.id, attempt: task.currentAttempt }).state,
      )
    )
      this.store.releaseExitedProofReservations({ taskId: task.id, attempt: task.currentAttempt });
  }
  /** `leased` when the caller already holds the task's lease. */
  private async retryTask(
    taskId: string,
    options: RetryOptions,
    leased = false,
    leftoversPrepared = false,
  ): Promise<RunningWorker | null> {
    if (!leased) {
      const current = this.store.task(taskId);
      options = { ...options, expectedAttempt: options.expectedAttempt ?? current.currentAttempt };
      const nextBrief = options.brief === undefined ? current.brief : this.validateBrief(options.brief, taskId).brief;
      this.assertSourceDependencyReshape(current, nextBrief, undefined);
      this.assertLocalAcceptanceCustody(current, nextBrief);
      if (current.brief.kind === 'verification' && nextBrief.kind !== 'verification')
        throw new Error('registered proof contracts cannot become product retries');
      if (nextBrief.kind === 'verification') {
        this.assertProofStart({ ...current, brief: nextBrief });
        await this.refreshProofAdmission({ ...current, brief: nextBrief });
      }
    }
    // Wait for host capacity before taking the task's lease, so a waiting task can still be reshaped or stopped.
    const plan = leased ? undefined : this.retryPlan(taskId, options);
    const targetAttempt = plan && !plan.hold ? this.store.task(taskId).currentAttempt + 1 : undefined;
    const releaseCapacity =
      plan && !plan.hold
        ? await awaitHostCapacity(this.store, this.settings.stateDirectory, plan.first, taskId, targetAttempt, {
            policy: this.settings.policy?.capacity,
            urgent: this.store.task(taskId).brief.urgent,
            goal: this.store.task(taskId).brief.goal,
            goalMaxInFlight: this.settings.policy?.goalMaxInFlight ?? defaultPolicy.goalMaxInFlight,
            excludeTaskId: taskId,
          })
        : () => {};
    let lease: ReturnType<typeof acquireDirectoryLeaseWaiting> | undefined;
    try {
      lease = leased
        ? undefined
        : acquireDirectoryLeaseWaiting(
            join(this.settings.stateDirectory, 'leases', taskId),
            undefined,
            this.settings.policy?.leases,
          );
      let task = this.store.task(taskId);
      if (options.expectedAttempt !== undefined && task.currentAttempt !== options.expectedAttempt)
        throw new StaleAttemptError({ taskId, attempt: options.expectedAttempt }, task.currentAttempt);
      const ref = { taskId, attempt: task.currentAttempt };
      const prior = ref.attempt ? this.store.attempt(ref) : undefined;
      const retryDrain = retryDrainState(prior);
      if (retryDrain) {
        const intent = this.store.retryIntent(ref);
        if (intent?.status === 'pending') options = { ...intent.options, expectedAttempt: ref.attempt };
      }
      if (!retryDrain && options.brief === undefined) {
        const proposal = consumeApplicableBriefProposal(this.store, task);
        if (proposal) {
          const briefPath = join(
            this.settings.stateDirectory,
            'briefs',
            `${taskId}-proposed-${crypto.randomUUID()}.md`,
          );
          mkdirSync(dirname(briefPath), { recursive: true });
          writeFileSync(briefPath, proposal.markdown, { flag: 'wx' });
          options = { ...options, brief: briefPath };
        }
      }
      this.store.assertRetryAllowed(ref);
      if (!task.branch || !task.base) throw new Error('Imported attempts need a dispatchable contract before retry');
      const pageDataRepair = Boolean(options.pageDataRepairKey);
      if (pageDataRepair && !/^[a-f0-9]{64}$/.test(options.pageDataRepairKey!))
        throw new Error('page-data repair key must be a SHA-256 identifier');
      if (pageDataRepair && !['integrated', 'merged'].includes(task.state))
        throw new Error(`page-data repair cannot resume a ${task.state} task`);
      if (pageDataRepair) {
        const previous = this.store.attempt({ taskId, attempt: task.currentAttempt });
        if (
          ['pending', 'running', 'waiting'].includes(previous.state) ||
          !attemptSession(previous, this.settings.policy?.records) ||
          !agentAdapter(previous.profile.cli).canResume
        )
          throw new PageDataSessionUnavailableError('page-data repair has no retained resumable session');
      }
      if (!['ready', 'running', 'landing', 'stopped', 'held'].includes(task.state) && !pageDataRepair)
        throw new Error(`cannot retry ${task.state} task`);
      const reshaped = options.brief === undefined ? undefined : this.validateBrief(options.brief, taskId);
      if (reshaped && (reshaped.brief.goal !== task.brief.goal || reshaped.brief.manager !== task.brief.manager))
        throw new Error('a reshaped brief must keep the same goal and manager');
      if (task.currentAttempt > 0 && reshaped && sameBriefText(reshaped.brief.markdown, task.brief.markdown))
        throw new BriefContractUnchangedError();
      const changedBrief = reshaped !== undefined && !sameBriefText(reshaped.brief.markdown, task.brief.markdown);
      const briefChange = changedBrief
        ? {
            previousBriefHash: task.pendingBriefChange?.previousBriefHash ?? briefHash(task.brief.markdown),
            newBriefHash: briefHash(reshaped.brief.markdown),
          }
        : task.pendingBriefChange;
      const nextBrief = reshaped?.brief ?? task.brief;
      if (task.brief.kind === 'verification' && nextBrief.kind !== 'verification')
        throw new Error('registered proof contracts cannot become product retries');
      if (nextBrief.kind === 'verification') {
        this.assertProofStart({ ...task, brief: nextBrief });
        await this.refreshProofAdmission({ ...task, brief: nextBrief });
        if (!this.store.proofCapacityAvailable(nextBrief.goal, task.id)) {
          this.store.saveRetryIntent(ref, {});
          if (!retryDrain)
            this.store.event(ref, 'proof-capacity-queued', {
              goal: nextBrief.goal,
              reason: this.store.proofCapacityReason(nextBrief.goal, task.id),
            });
          throw new ProofCapacityQueuedError();
        }
      }
      this.assertLocalAcceptanceCustody(task, nextBrief);
      const nextTaskClass = reshaped?.taskClass ?? task.taskClass;
      if (!nextBrief.acceptance.command.length && !nextBrief.acceptance.workerOwned)
        throw new Error('Imported attempts need a dispatchable contract before retry');
      const heldAmendment = task.state === 'held' && reshaped !== undefined;
      if (heldAmendment) {
        const briefPath = join(this.settings.stateDirectory, 'briefs', `${taskId}-held-${crypto.randomUUID()}.md`);
        mkdirSync(dirname(briefPath), { recursive: true });
        writeFileSync(briefPath, nextBrief.markdown, { flag: 'wx' });
        task = this.store.updateHeldRetryTask(
          { taskId, attempt: task.currentAttempt },
          (current) => {
            current.brief = nextBrief;
            current.briefPath = briefPath;
            current.taskClass = nextTaskClass;
            if (changedBrief && briefChange) current.pendingBriefChange = briefChange;
          },
          { reshapeHeld: true },
        );
      }
      // A held task stays held while its dependencies are unmet, reshaped or not; once they are met it starts.
      const currentRunning = (retryDrain ?? prior?.state) === 'running';
      if (task.state === 'held' && prior?.state === 'running') return null;
      if ((reshaped || task.state === 'held' || !currentRunning) && !this.dependenciesMet({ brief: nextBrief })) {
        if (!heldAmendment) {
          const briefPath = join(this.settings.stateDirectory, 'briefs', `${taskId}-held-${crypto.randomUUID()}.md`);
          mkdirSync(dirname(briefPath), { recursive: true });
          writeFileSync(briefPath, nextBrief.markdown, { flag: 'wx' });
          this.store.updateHeldRetryTask(
            { taskId, attempt: task.currentAttempt },
            (current) => {
              current.brief = nextBrief;
              current.briefPath = briefPath;
              current.taskClass = nextTaskClass;
              current.state = 'held';
              if (changedBrief && briefChange) current.pendingBriefChange = briefChange;
            },
            { abandonPending: true },
          );
        }
        return null;
      }
      if (heldAmendment) {
        const releaseRef = { taskId, attempt: task.currentAttempt };
        task = this.store.releaseHeldRetryTask(releaseRef, (current) => {
          current.state = 'ready';
        });
        // Leave the amended task available to stop or reshape while it waits for capacity.
        lease?.release();
        lease = undefined;
        const startOptions = { ...options };
        delete startOptions.brief;
        return task.brief.after.length ? this.retryHeld(taskId) : this.retryTask(taskId, startOptions);
      }
      if (!leftoversPrepared && !pageDataRepair)
        task = await this.prepareRetryWorktree(task, leased ? undefined : options, nextBrief.kind);
      const old = ref.attempt ? this.store.attempt(ref) : null;
      const pools = this.poolPolicies.read();
      // A chained task's first attempt continues the landed session it was offered: route, pool and resume follow it.
      const predecessor = old ?? (task.chain ? this.store.attempt(task.chain.from) : null);
      const previousConflict =
        options.escalation === 'rebase-conflict' && old
          ? priorRebaseConflict(this.store, taskId, old.attempt)
          : undefined;
      const heldRelease = this.store.events(taskId, task.currentAttempt).some((event) => {
        if (event.kind !== 'held-task-released') return false;
        try {
          return (JSON.parse(event.body) as { releasedAttempt?: unknown }).releasedAttempt === task.currentAttempt + 1;
        } catch {
          return false;
        }
      });
      const boundary = heldRelease
        ? 'held-release'
        : old?.escalation === 'import'
          ? 'adopted-legacy'
          : old
            ? 'retry'
            : 'fresh';
      const origin = old?.escalation === 'import' ? 'adopted-legacy' : 'managed';
      const oldConfigDirectory = old
        ? pools.find((candidate) => candidate.name === old.pool)?.configDirectory
        : undefined;
      const table = readRouting(this.settings.routingFile, this.settings.policy?.routing);
      const pinned = hasProfilePin(nextBrief);
      // A retry or chained task must not inherit an effort pin that its current route no longer offers.
      const routable = (candidate: Profile) =>
        nextTaskClass === 'mechanical' ||
        [
          ...retryFallbacks(table, nextTaskClass),
          ...table.experiments.filter((e) => e.open && e.class === nextTaskClass).flatMap((e) => e.profiles),
        ].some(
          (offered) =>
            offered.cli === candidate.cli &&
            offered.model === candidate.model &&
            (candidate.cli !== 'codex' || offered.effort === candidate.effort),
        );
      const route =
        nextBrief.kind !== 'verification' && !pinned && predecessor && routable(predecessor.profile)
          ? {
              profile: predecessor.profile,
              tableVersion: predecessor.tableVersion,
              experiment: predecessor.experiment,
            }
          : routeTask(nextBrief, task.sequence, table);
      const readings = pools.map((pool) =>
        withObservedExhaustion(this.reader(pool), pool, this.settings.stateDirectory),
      );
      const routing = readRouting(this.settings.routingFile, this.settings.policy?.routing);
      let fallbacks =
        options.profile || pinned || nextBrief.kind === 'verification' ? [] : retryFallbacks(routing, nextTaskClass);
      const paced = nextTaskClass === 'mechanical' || routing.classes[nextTaskClass]?.paced !== false;
      // A retry keeps its engine, but three failed attempts in a row on one model say the model is the problem: the
      // next attempt goes to the route's first other model. Failures no model change can fix do not count; for product
      // work on dev these include environment failures, whose retries resume the same session.
      const unswitchable = ['pool-exhausted', 'rebase-conflict', 'scope-growth'];
      if (devProductBrief(nextBrief)) unswitchable.push('environment');
      const recent = task.currentAttempt
        ? Array.from({ length: Math.min(3, task.currentAttempt) }, (_, index) =>
            this.store.attempt({ taskId, attempt: task.currentAttempt - index }),
          )
        : [];
      const sameModelFailures =
        !options.profile &&
        !pinned &&
        recent.length === 3 &&
        recent.every(
          (attempt) =>
            attempt.profile.model === old?.profile.model &&
            attempt.profile.cli === old?.profile.cli &&
            this.store.record({ taskId, attempt: attempt.attempt })?.outcome !== 'passed' &&
            !unswitchable.includes(attempt.escalation ?? ''),
        );
      const switched = sameModelFailures
        ? fallbacks.find((candidate) => candidate.model !== old!.profile.model || candidate.cli !== old!.profile.cli)
        : undefined;
      if (switched)
        fallbacks = fallbacks.filter((candidate) => candidate !== switched && candidate.model !== old!.profile.model);
      const paceThisSelection = !pinned && !options.profile && !switched && paced;
      const schedule = paceThisSelection ? readCodexSchedule(this.settings.stateDirectory) : undefined;
      const { profile, pool } = choosePoolWithFallback(
        pinned ? route.profile : (options.profile ?? switched ?? route.profile),
        fallbacks,
        pools,
        readings,
        withRetainedHistory(
          this.settings.stateDirectory,
          readings,
          {
            policy: this.settings.policy?.provider,
            running: this.store.runningAttemptsByPool(),
            ...(predecessor && !switched ? { preferred: predecessor.pool } : {}),
            ...(options.excludePools ? { exclude: options.excludePools } : {}),
          },
          this.settings.policy?.pacing.burnSpanMs ?? defaultPolicy.pacing.burnSpanMs,
        ),
        // A new task goes to the allowance that would otherwise expire unused first; an explicit profile, a switched
        // engine, or a class routed with paced: false keeps its order.
        pinned || options.profile || switched || !paced
          ? undefined
          : (candidate, now) => {
              const reading = readings.find((value) => value.pool === candidate.name);
              return reading
                ? pace(reading, candidate, now, schedule, this.settings.policy?.pacing)?.urgency
                : undefined;
            },
      );
      const oldSession =
        !old && task.chain
          ? task.chain.session
          : predecessor
            ? attemptSession(predecessor, this.settings.policy?.records)
            : null;
      // Releasing a contract amended after its worker settled starts a new conversation. A held check waiter is
      // different: release stops its waiting attempt, but its saved checks still need their original session.
      // Terminal records take precedence over checks retained from an earlier waiting turn.
      const continuingCheckWait =
        old &&
        (retryDrainState(old) ?? old.state) === 'stopped' &&
        Boolean(old.checks?.length) &&
        !this.store.record(old);
      // The flag lives on the task, so it survives capacity waits, dependency holds and restarts until used.
      const resumeFrom =
        !old && task.chain
          ? { pool: task.chain.pool, cli: task.chain.cli, model: task.chain.model }
          : predecessor
            ? { pool: predecessor.pool, cli: predecessor.profile.cli, model: predecessor.profile.model }
            : null;
      const resumeSession =
        // Cursor never resumes stored sessions, regardless of the provider-side store's size.
        !task.freshSession &&
        !options.freshSession &&
        !(heldRelease && briefChange && !continuingCheckWait) &&
        oldSession &&
        resumeFrom &&
        agentAdapter(profile.cli).canResume &&
        resumeFrom.pool === pool.name &&
        resumeFrom.cli === profile.cli &&
        resumeFrom.model === profile.model
          ? oldSession
          : undefined;
      if (pageDataRepair) {
        if (!resumeSession || !old || old.pool !== pool.name)
          throw new PageDataSessionUnavailableError(
            'page-data repair cannot resume the retained session on its original provider pool',
          );
        task = await this.prepareRetryWorktree(task, options, nextBrief.kind);
      }
      const make = (n: number): Attempt => ({
        taskId,
        attempt: n,
        state: 'pending',
        ...(briefChange ?? {}),
        profile,
        pool: pool.name,
        tableVersion: route.tableVersion,
        experiment: route.experiment,
        startedAt: new Date().toISOString(),
        endedAt: null,
        process: null,
        driver: null,
        logPath: join(this.settings.stateDirectory, 'runs', taskId, `${n}.jsonl`),
        evidencePath: join(this.settings.stateDirectory, 'evidence', taskId, String(n)),
        auxiliaryProcesses: [],
        session: null,
        fixRound: options.fixRound ?? old?.fixRound ?? 0,
        consulted: options.consulted ?? old?.consulted ?? false,
        previousFailure: ['environment', 'pool-exhausted'].includes(options.escalation ?? '')
          ? (old?.previousFailure ?? null)
          : (old?.failure?.fingerprint ?? old?.previousFailure ?? null),
        failure: null,
        escalation: options.escalation ?? null,
        before: readings.find((r) => r.pool === pool.name) ?? null,
        after: null,
        exitCode: null,
        result: '',
        blocker: null,
        approaches: old?.approaches ?? [],
      });
      const next = this.store.nextAttempt(ref, make, oldConfigDirectory, nextBrief.kind === 'verification', {
        pageDataRepair,
      });
      if (options.pageDataRepairKey)
        this.store.event(next, 'page-data-repair', { repairKey: options.pageDataRepairKey });
      this.writeTaskPriority(this.store.task(taskId));
      this.store.assertCurrent(next);
      this.store.finalizeSuperseded(
        next,
        (previous) => {
          const previousPool = this.settings.pools.find((p) => p.name === previous.pool);
          return previousPool ? this.reader(previousPool) : null;
        },
        (previous) => this.settings.pools.find((p) => p.name === previous.pool)?.configDirectory,
      );
      if (reshaped) {
        const briefPath = join(this.settings.stateDirectory, 'briefs', `${taskId}-${next.attempt}.md`);
        mkdirSync(dirname(briefPath), { recursive: true });
        writeFileSync(briefPath, reshaped.brief.markdown, { flag: 'wx' });
        task = this.store.updateTask({ taskId, attempt: next.attempt }, (current) => {
          current.brief = reshaped.brief;
          current.briefPath = briefPath;
          current.taskClass = nextTaskClass;
          delete current.pendingBriefChange;
        });
      } else if (briefChange) {
        task = this.store.updateTask({ taskId, attempt: next.attempt }, (current) => {
          delete current.pendingBriefChange;
        });
      } else task = this.store.task(taskId);
      if (task.freshSession)
        task = this.store.updateTask({ taskId, attempt: next.attempt }, (current) => {
          delete current.freshSession;
        });
      let setupStep = 'committing frozen acceptance files';
      let retryPrepared = false;
      try {
        if (task.brief.kind === 'verification') {
          setupStep = 'preflighting original proof';
          requireOriginalProofProfile(profile);
          if (task.brief.criticalPath) throw new Error('proof requires ordinary Codex routing');
          const missing = preflightProof(task.worktree, task.brief, this.settings.policy?.proof);
          if (missing.length)
            throw new Error(`Proof pending/unavailable: captured inputs missing: ${missing.join(', ')}`);
          task = prepareProofWorktree(this.settings, this.store, task, next);
          setupStep = 'installing worktree dependencies';
          installWorktreeDependencies(task.worktree, this.settings);
          if (
            existsSync(join(task.worktree, 'package.json')) &&
            !existsSync(join(task.worktree, 'node_modules/.bin/bun'))
          )
            throw new Error(
              'Proof dependency preparation did not provide node_modules/.bin/bun; no system Bun fallback is allowed',
            );
          // Ordinary shared/pinned preparation is outside SQLite, before any worker can invoke its command.
          this.assertProofCaptureReachable(task);
          this.store.event(next, 'proof-command-ready', {
            sourceCommit: task.brief.proof!.sourceCommit,
            argv: task.brief.acceptance.command,
            cwd: task.worktree,
          });
          const context = captureLaunchContext(this.store, next, boundary, origin);
          retryPrepared = true;
          return await this.launcher(
            this.store,
            task,
            next,
            pool,
            applyRenderedPrompt(
              this.store,
              next,
              renderWorkerPrompt({
                task,
                evidence: options.evidence,
                landingDiagnostic: options.landingDiagnostic,
                resolutionFiles: [],
                mainCheckout: this.settings.mainCheckout,
                launchContext: context,
                stateDirectory: this.settings.stateDirectory,
                policy: this.settings.policy,
              }),
            ),
            this.settings.codex,
            resumeSession,
            this.settings.policy,
          );
        }
        if (task.workspace) {
          if (webModule(task.brief, this.settings) !== task.workspace.module)
            throw new Error('reshape outside a shared module requires a new isolated task');
          const controller = new WorkspaceController(this.settings, this.store);
          return await controller.withLaunch(task.workspace.module, async () => {
            controller.syncIdle(task.workspace!.module, task.id);
            prepareSharedFrozen(this.settings, this.store, task);
            task = this.store.task(taskId);
            if (
              !dependencyInstallationMatches(task.worktree) &&
              !sourceOnlyDependencyInstallCanBeSkipped(this.settings, task)
            ) {
              setupStep = 'installing worktree dependencies';
              const peer = this.store
                .tasks()
                .find(
                  (candidate) =>
                    candidate.id !== task.id &&
                    candidate.worktree === task.worktree &&
                    this.store
                      .attempts(candidate.id)
                      .some(
                        (attempt) =>
                          ['pending', 'running'].includes(attempt.state) ||
                          (attempt.process !== null && sameProcess(attempt.process)) ||
                          unresolvedCheckIds(candidate, attempt).length > 0,
                      ),
                );
              if (peer)
                throw new Error(
                  `Cannot refresh dependencies in ${task.worktree}: workspace custody held by task ${peer.id}`,
                );
              if (git(task.worktree, ['diff', '--name-only', '--diff-filter=U', '-z'], this.settings.policy?.merge))
                throw new Error(`Cannot refresh dependencies in ${task.worktree}: unresolved workspace paths`);
              installWorktreeDependencies(task.worktree, this.settings);
            }
            const context = captureLaunchContext(this.store, next, boundary, origin);
            const prompt = applyRenderedPrompt(
              this.store,
              next,
              renderWorkerPrompt({
                task,
                evidence: options.evidence,
                consultation: options.consultation,
                landingDiagnostic: options.landingDiagnostic,
                resolutionFiles: [],
                mainCheckout: this.settings.mainCheckout,
                launchContext: context,
                stateDirectory: this.settings.stateDirectory,
                policy: this.settings.policy,
              }),
            );
            retryPrepared = true;
            return await this.launcher(
              this.store,
              task,
              next,
              pool,
              prompt,
              this.settings.codex,
              resumeSession,
              this.settings.policy,
            );
          });
        }
        setupStep = 'committing frozen acceptance files';
        const frozenBlocks = parseFrozenFiles(task.brief.markdown, task.brief.paths, this.settings.policy?.brief);
        const priorFiles = frozenFiles(task);
        const frozen = commitFrozenFiles(
          task.worktree,
          frozenBlocks,
          this.settings.formatCommand,
          task.base,
          priorFiles,
        );
        task = this.store.updateTask(next, (current) => {
          (current as FrozenTask).frozenFiles = frozen.files.map(({ path, hash }) => ({ path, hash }));
        });
        reportFrozenFormatError(frozen.formatterError);
        setupStep = `rebasing onto current ${taskBaseBranch(this.settings, task.brief)}`;
        const integration = taskBaseHead(this.settings, task.brief);
        const tip = git(task.worktree, ['rev-parse', 'HEAD'], this.settings.policy?.merge);
        const workerCommit = previousConflict?.workerCommit ?? tip;
        const rebaseLog = `${next.logPath}.rebase`;
        mkdirSync(dirname(rebaseLog), { recursive: true });
        let files: string[] = [];
        if (task.base !== integration) {
          const commits = Number(
            git(task.worktree, ['rev-list', '--count', `${task.base}..${tip}`], this.settings.policy?.merge),
          );
          if (commits > 0) {
            try {
              // Integration derived files such as bun.lock are regenerated by rebaseOnto before the retry starts.
              rebaseOnto(
                task.worktree,
                integration,
                task.base,
                rebaseLog,
                this.settings.derivedFiles,
                task.brief.paths,
                this.settings.policy?.brief,
                this.settings.policy?.merge,
              );
            } catch (error) {
              files = git(task.worktree, ['diff', '--name-only', '--diff-filter=U', '-z'], this.settings.policy?.merge)
                .split('\0')
                .filter(Boolean);
              if (!files.length) throw error;
            }
          } else git(task.worktree, ['reset', '--hard', integration], this.settings.policy?.merge);
        }
        task = this.store.updateTask(next, (current) => {
          current.base = integration;
        });
        if (options.escalation === 'rebase-conflict') {
          const controllerHead = git(
            task.worktree,
            ['rev-parse', `${task.branch}^{commit}`],
            this.settings.policy?.merge,
          );
          this.store.event(next, 'worker-source-baseline', { workerCommit, controllerHead });
        }
        // Name conflicted files only while a rebase is really in progress here; otherwise the prompt sent the worker to
        // continue a rebase that did not exist (the retry's own rebase onto its base had applied cleanly).
        const rebasing = ['rebase-merge', 'rebase-apply'].some((name) =>
          existsSync(
            resolve(task.worktree, git(task.worktree, ['rev-parse', '--git-path', name], this.settings.policy?.merge)),
          ),
        );
        if (!files.length)
          files = git(task.worktree, ['diff', '--name-only', '--diff-filter=U', '-z'], this.settings.policy?.merge)
            .split('\0')
            .filter(Boolean);
        if (!files.length && options.escalation === 'rebase-conflict' && rebasing) files = options.conflictFiles ?? [];
        if (!files.length && !rebasing && !sourceOnlyDependencyInstallCanBeSkipped(this.settings, task)) {
          setupStep = 'installing worktree dependencies';
          installWorktreeDependencies(task.worktree, this.settings);
        }
        const context = captureLaunchContext(this.store, next, boundary, origin);
        const prompt = applyRenderedPrompt(
          this.store,
          next,
          renderWorkerPrompt({
            task,
            evidence: options.evidence,
            consultation: options.consultation,
            landingDiagnostic: options.landingDiagnostic,
            resolutionFiles: files,
            mainCheckout: this.settings.mainCheckout,
            launchContext: context,
            stateDirectory: this.settings.stateDirectory,
            policy: this.settings.policy,
          }),
        );
        retryPrepared = true;
        return await this.launcher(
          this.store,
          task,
          next,
          pool,
          prompt,
          this.settings.codex,
          resumeSession,
          this.settings.policy,
        );
      } catch (error) {
        const failed = this.store.updateAttempt(next, (a) => {
          a.state = 'exited';
          a.endedAt = new Date().toISOString();
          a.result = String(error);
          a.exitCode = -1;
          a.failureKind = 'tool';
          a.after = this.reader(pool);
        });
        this.store.putRecord(
          makeRecord(
            this.store.task(taskId),
            failed,
            readMeasurement(failed, {
              policy: this.settings.policy ?? defaultPolicy,
              configDirectory: pool.configDirectory,
            }),
            'stopped',
          ),
        );
        this.store.event(next, 'launch-failed', { error: String(error) });
        this.store.updateTask(next, (t) => {
          t.state = 'stopped';
        });
        if (error instanceof ProofCapacityQueuedError) {
          this.store.saveRetryIntent(next, {});
          this.store.event(next, 'proof-capacity-queued', { goal: task.brief.goal });
        } else if (!retryPrepared) {
          const inbox = new SqliteManagerInbox(
            this.store.db,
            this.settings.integration.inboxDirectory,
            undefined,
            this.settings.policy?.inbox,
          );
          const manager = this.store.task(taskId).brief.manager;
          if (error instanceof DependencyInstallError) {
            throw reportRetryInstallFailure(
              inbox,
              {
                manager,
                operations: this.settings.integration.operationsManager ?? this.settings.integration.supermanager,
                taskId,
                attempt: next.attempt,
              },
              error,
            );
          }
          const detail = String(error)
            .replace(/[\r\n]+/g, ' ')
            .slice(0, (this.settings.policy ?? defaultPolicy).worker.retrySetupCharacters);
          const event = {
            managerId: manager,
            taskId,
            kind: 'environment' as const,
            summary: `environment: retry setup failed during ${setupStep}: ${detail}`.slice(
              0,
              (this.settings.policy ?? defaultPolicy).worker.summaryCharacters,
            ),
          };
          inbox.deliver(event);
        }
        throw error;
      }
    } finally {
      lease?.release();
      releaseCapacity();
    }
  }
  async stop(taskId: string, cancelled = false): Promise<void> {
    const lease = acquireDirectoryLeaseWaiting(
      join(this.settings.stateDirectory, 'leases', taskId),
      undefined,
      this.settings.policy?.leases,
    );
    let settlementLease: ReturnType<typeof acquireDirectoryLease> | undefined;
    try {
      let task = this.store.task(taskId);
      const ref = { taskId, attempt: task.currentAttempt };
      if (task.state === 'integrated' || task.state === 'merged' || task.state === 'cancelled')
        throw new Error(`cannot stop ${task.state} task`);
      if (!task.currentAttempt) {
        this.store.updateTask(ref, (t) => {
          t.state = cancelled ? 'cancelled' : 'stopped';
        });
        await this.reapOwnedResources(this.store.task(taskId));
        this.notifyUnlandedSourceDependencies([taskId]);
        return;
      }
      const settleLogPath = this.store.attempt(ref).logPath;
      // A worker's exit may wake its follower while cancellation is still reaping descendants.
      settlementLease = acquireDirectoryLeaseWaiting(
        `${settleLogPath}.settle`,
        undefined,
        this.settings.policy?.leases,
      );
      task = this.store.task(taskId);
      if (task.currentAttempt !== ref.attempt || ['integrated', 'merged'].includes(task.state))
        throw new StaleAttemptError(ref, task.currentAttempt);
      const intent = this.store.beginTermination(ref, cancelled ? 'cancel' : 'stop');
      if (intent.state !== 'complete') {
        if (intent.processIdentity === 'unknown')
          throw new Error(
            `${intent.operation} request retained with unknown process identity for task ${taskId} attempt ${ref.attempt}`,
          );
        if (intent.processIdentity === 'not-started') {
          if (!this.neverLaunchedAbsent(task, ref))
            throw new Error(
              `${intent.operation} request retained with never-launched identity for task ${taskId} attempt ${ref.attempt} until current PID absence and worktree clearance are confirmed`,
            );
        } else if (intent.processIdentity === 'waiting') {
          try {
            await terminateWaitingCheckRunners(
              task.worktree,
              this.store.attempt(ref).checks ?? [],
              intent.operation,
              this.settings.terminationGraceMs,
              this.settings.policy?.process,
            );
          } catch (error) {
            this.store.finishTermination(ref, String(error));
            throw error;
          }
        } else {
          try {
            const owned = new Map(
              [intent.process, ...intent.auxiliaryProcesses]
                .filter((identity): identity is NonNullable<typeof identity> => identity !== null)
                .map((identity) => [`${identity.pid}:${identity.start}:${identity.boot}:${identity.group}`, identity]),
            );
            for (const process of owned.values())
              await terminateProcessGroup(process, this.settings.terminationGraceMs, this.settings.policy?.process);
          } catch (error) {
            this.store.finishTermination(ref, String(error));
            throw error;
          }
        }
        this.store.finishTermination(ref);
      }
      this.closeCurrentTermination(taskId, ref);
      await this.reapOwnedResources(this.store.task(taskId));
      this.notifyUnlandedSourceDependencies([taskId]);
    } finally {
      settlementLease?.release();
      lease.release();
    }
  }
  /** Resume the saved stop through the same command path after a controller restart. */
  async resumeTermination(taskId: string): Promise<void> {
    const task = this.store.task(taskId);
    if (!task.currentAttempt) return;
    const ref = { taskId, attempt: task.currentAttempt };
    const intent = this.store.attempt(ref).terminationIntent;
    if (!intent) return;
    const attempt = this.store.attempt(ref);
    if (
      (retryDrainState(attempt) ?? attempt.state) === 'waiting' &&
      attempt.process == null &&
      intent.processIdentity === 'unknown' &&
      !intent.settledAt
    ) {
      if (intent.operation === 'cancel') await this.cancel(taskId);
      else await this.stop(taskId);
      return;
    }
    if (
      intent.processIdentity === 'unknown' ||
      (intent.processIdentity === 'not-started' && intent.state !== 'complete')
    ) {
      await this.settleUnknownTermination(taskId);
      return;
    }
    if (intent.settledAt) return;
    if (intent.operation === 'cancel') await this.cancel(taskId);
    else await this.stop(taskId);
  }
  async cancel(taskId: string): Promise<void> {
    await this.stop(taskId, true);
    const dependency = this.store.task(taskId);
    const heldByManager = new Map<string, { source: string[]; advisory: string[] }>();
    for (const task of this.store.activeTasks()) {
      if (task.state !== 'held' || !task.brief.after.includes(taskId)) continue;
      const held = heldByManager.get(task.brief.manager) ?? { source: [], advisory: [] };
      const ids = task.brief.afterSource?.includes(taskId) ? held.source : held.advisory;
      ids.push(task.id);
      heldByManager.set(task.brief.manager, held);
    }
    const inbox = new SqliteManagerInbox(
      this.store.db,
      this.settings.integration.inboxDirectory,
      undefined,
      this.settings.policy?.inbox,
    );
    for (const [managerId, heldTasks] of heldByManager) {
      const summary = heldTasks.source.length
        ? `Predecessor ${taskId} ended cancelled without integration; source-required held task(s) ${heldTasks.source.join(', ')} remain held. Integrate a commit from that predecessor into each task's target branch, or use an authenticated reshape to remove or replace afterSource with evidence.${heldTasks.advisory.length ? ` Advisory held tasks ${heldTasks.advisory.join(', ')} retain ordinary after release behavior.` : ''}`
        : `Cancelled predecessor ${taskId} ended without landing; held tasks ${heldTasks.advisory.join(', ')} no longer wait for it.`;
      const event = {
        managerId,
        taskId,
        kind: 'instruction' as const,
        summary,
      };
      this.store.notifyDroppedDependency({ taskId, attempt: dependency.currentAttempt }, event, (notice) =>
        inbox.deliver(notice),
      );
    }
  }
  /** Later integration follows the stabilize branch. A running attempt is left alone. */
  retarget(taskId: string, target: string): Task {
    if (target !== 'stabilize') throw new Error('retarget only accepts stabilize');
    const task = this.store.task(taskId);
    if (task.state === 'integrated' || task.state === 'merged' || task.state === 'cancelled')
      throw new Error(`cannot retarget ${task.state} task`);
    const head = branchHead(this.settings, this.settings.stabilizeBranch, false);
    if (!task.base) throw new Error('task has no recorded base commit');
    try {
      git(this.settings.mainCheckout, ['merge-base', '--is-ancestor', task.base, head], this.settings.policy?.merge);
    } catch {
      throw new Error('recorded base commit is not an ancestor of the stabilize head');
    }
    const markdown = withStabilizeTarget(task.brief.markdown);
    const brief = parseBrief(
      markdown,
      readRiskOwnership(this.settings.riskAreasFile, this.settings.policy?.brief),
      this.settings.policy?.brief,
    );
    const ref = { taskId, attempt: task.currentAttempt };
    const apply = (current: Task) => {
      writeFileSync(current.briefPath, markdown);
      current.brief = brief;
    };
    try {
      return this.store.updateTask(ref, apply);
    } catch (error) {
      if (error instanceof StaleAttemptError) return this.store.updateHeldRetryTask(ref, apply);
      throw error;
    }
  }
  private async reapOwnedResources(task: Task): Promise<void> {
    await reapAttemptResources({
      taskId: task.id,
      stateDirectory: this.settings.stateDirectory,
      ...(task.workspace ? {} : { worktree: task.worktree }),
      graceMs: this.settings.terminationGraceMs,
      containers: this.settings.policy?.containers ?? defaultPolicy.containers,
    });
  }
  completionScope(goal: string): string[] {
    return this.store.db
      .query(
        "SELECT id FROM worker_tasks WHERE json_extract(body, '$.brief.goal')=? AND json_extract(body, '$.state') != 'cancelled' AND json_extract(body, '$.brief.kind') != 'verification' ORDER BY sequence",
      )
      .all(goal)
      .map((row) => (row as { id: string }).id);
  }
}
