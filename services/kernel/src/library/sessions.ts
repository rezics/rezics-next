import { decodeLibraryProfilePin, sameLibraryProfilePin } from './profile-pin.ts';
import { applyJournalPatch, sameJournalValues, recordedProgressValues } from '@rezics/progress';
import type { Release } from '@rezics/definitions';
import type { Pool } from 'pg';
import { checkMainRead } from '../command/command.ts';
import { readAccount, deadlineClient, within } from './access-port.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import {
  AccessUnavailableError,
  CommandUnavailableError,
  classifyUnavailability,
  throwAccessUnavailable,
} from '../access/unavailable.ts';
import type { KernelClock } from '../clock.ts';
import {
  authoritativeTimeValue,
  mintReadTime,
  noEffect,
  releaseOperationalTime,
  type CommandTransaction,
} from '../command/command.ts';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding, type CursorKey } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { admitComposedEntryProgress, createLibraryCommandRunner } from './command-support.ts';
import { LibraryNotFoundError, requireRoute, sameAccountRoute } from './collection-command-work.ts';
import {
  changeIntent,
  correctOccurrence,
  nextUnitCount,
  parseRecord,
  parseProgressMeasureCreate,
  parseSessionCreate,
  transition,
  type ProgressAction,
  type ProgressOutcome,
} from './progress.ts';
import type {
  ProgressMeasurePresentation,
  ProgressPresentation,
  ProgressSession,
  ProgressSessionUpdate,
} from './progress-model.ts';
import * as store from './progress-store.ts';
import {
  readLibraryProfileSourceObservation,
  sameLibraryProfileAnchor,
  type LibraryProfileAnchor,
} from './profile-source.ts';
import type { LibraryProfilePin } from './profile.ts';
import {
  compatibleProgressUnits,
  nativeProgressUnit,
  resolveLibraryProfilePin,
  type LibraryProfileDescriptor,
} from './profile.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { WORK_STEP_DEADLINE_MS } from './work-step-deadline.ts';
import { createShelfHeads, createProgressActivity } from './shelf-heads.ts';
import { prepareProgressPresentation } from './progress-presentation.ts';
import {
  sessionLockPlan,
  consumeSessionWork,
  sessionSourceWork,
  sessionReleaseWork,
  sessionSnapshotWork,
  sessionPartitionWork,
  sessionHeadWork,
  sessionActivityWork,
  sessionShelfWork,
  sessionPresentationWork,
  sessionReadTimeWork,
  retainSessionOperands,
  sessionReadOperationPlan,
} from './session-operation-bounds.ts';
import { currentCommandWorkAssociation } from '../command/work-context.ts';
import { clearProgressValues, isProgressClear } from './progress-commands.ts';
import { enterShelfWrite } from './shelf-counter-owner.ts';
import { parseProgressSessionJournalPatch } from './progress-journal.ts';
import { requireLibraryDomain } from './domain-binding.ts';
import { peekHostedReadingPort } from './hosted-reading-bind.ts';
import { validateHostedProgressSource } from './hosted-reading-validate.ts';
import { hostedChapterAddress, sameHostedChapter, type HostedProgressSource } from './contract/hosted-reading.ts';

type Dependencies = { pool: Pool; access: Access; tokens: KeyRing; clock?: KernelClock };
type Page = { limit?: number; cursor?: string; origin?: string; language?: string };
type Client = CommandTransaction;

async function admitHostedProgressSource(
  actor: AccountActor,
  subjectId: string,
  source: HostedProgressSource,
  deadline: number,
): Promise<HostedProgressSource | undefined> {
  const content = peekHostedReadingPort();
  if (!content?.validateMetadataSelection) throw new AccessUnavailableError('overloaded');
  const result = await content.validateMetadataSelection(
    actor,
    { ...hostedChapterAddress(source), subjectId },
    deadline,
  );
  if (!result.ok) return undefined;
  const selected = {
    ...source,
    ...(source.bodyLanguage === undefined && result.address.bodyLanguage !== undefined
      ? { bodyLanguage: result.address.bodyLanguage }
      : {}),
  };
  if (!sameHostedChapter(selected, result.address)) return undefined;
  return validateHostedProgressSource(selected, 'dependency_unavailable');
}

function boundedSessionReadOptions() {
  return {
    deadlineError: () => new AccessUnavailableError('deadline'),
    mapError(error: unknown) {
      if (error instanceof CommandUnavailableError) return error;
      try {
        throwAccessUnavailable(error);
      } catch (mapped) {
        return mapped;
      }
      return error;
    },
    isUncertainError: (error: unknown) => classifyUnavailability(error) !== undefined,
    isUncertainSettledQueryError: () => true,
  };
}

export type ProgressSessionJournalAdmission = {
  identity: unknown;
  prepare?: () => Promise<void>;
  assert: (tx: CommandTransaction) => Promise<void>;
};
export type ExpectedProgressIdentity = {
  subjectId: string;
  // Profile-only review binds the native identity epoch and immutable release.
  // Callers reviewing a particular source component also retain its exact coordinates.
  requestedSubjectId?: string | null;
  acceptingType: string;
  identityEpoch: string;
  component?: { partition: number; epoch: number; position: string };
};
type ExpectedProgressBinding = ExpectedProgressIdentity & {
  profilePin: LibraryProfilePin;
};
type ArchiveSessionStart = {
  sourceTimes: { startedAt: string; lastChangedAt: string };
  version: ExpectedProgressIdentity | null;
};

function assertExpectedIdentity(anchor: LibraryProfileAnchor | undefined, expected?: ExpectedProgressIdentity) {
  if (
    expected &&
    (!anchor ||
      anchor.subjectId !== expected.subjectId ||
      (Object.hasOwn(expected, 'requestedSubjectId') && anchor.requestedSubjectId !== expected.requestedSubjectId) ||
      anchor.acceptingType !== expected.acceptingType ||
      anchor.identityEpoch.toString() !== expected.identityEpoch ||
      (expected.component !== undefined &&
        (anchor.component.partition !== expected.component.partition ||
          anchor.component.epoch !== expected.component.epoch ||
          anchor.component.position.toString() !== expected.component.position)))
  )
    throw new ProblemError('conflict');
}

function assertExpectedBinding(
  observation: Awaited<ReturnType<typeof readLibraryProfileSourceObservation>>,
  expected?: ExpectedProgressBinding,
) {
  assertExpectedIdentity(observation?.anchor, expected);
  const source = observation?.source;
  if (expected && (source?.kind !== 'supported' || !sameLibraryProfilePin(source.pin, expected.profilePin)))
    throw new ProblemError('conflict');
}

export class ProgressInvalidError extends Error {
  constructor(readonly field: string) {
    super(`Invalid progress field: ${field}`);
    this.name = 'ProgressInvalidError';
  }
}

export class ProgressConflictError extends Error {
  constructor() {
    super('Progress revision conflicts');
    this.name = 'ProgressConflictError';
  }
}

function valid<T>(result: ProgressOutcome<T>): T {
  if (!result.ok) throw new ProgressInvalidError(result.field);
  return result.value;
}

function account(actor: Actor, action: string): AccountActor {
  if (actor.kind !== 'account' || routeOf(actor.accountId) === null || !actor.scopes.includes(action)) {
    throw new GrantDeniedError();
  }
  return actor;
}

function historyGuard(owner: AccountActor, input: unknown) {
  const value = retainSessionOperands(input);
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, 'onlyIfNoOtherHistory'))
    return { value, guarded: false };
  const { onlyIfNoOtherHistory, ...rest } = value as Record<string, unknown>;
  if (onlyIfNoOtherHistory !== true) throw new ProgressInvalidError('onlyIfNoOtherHistory');
  account(owner, 'progress_session:list');
  return { value: rest, guarded: true };
}

function revisionInput(input: unknown): { revision: number; record: Record<string, unknown> } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new ProgressInvalidError('revision');
  const { revision, ...record } = input as Record<string, unknown>;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1 || revision >= 2_147_483_647) {
    throw new ProgressInvalidError('revision');
  }
  return { revision, record };
}

function event(session: Pick<ProgressSession, 'accountId' | 'id'>) {
  return {
    type: 'com.rezics.library.progress_session.updated.v1',
    subject: session.accountId,
    data: { sessionId: session.id },
  };
}

/** Private progress commands and snapshot/keyset reads on the owning account's partition. */
export function createSessionCommands(config: Dependencies) {
  const { pool, access, tokens, clock } = config;
  const runner = createLibraryCommandRunner({ pool, access, ...(clock === undefined ? {} : { clock }) });

  const heads = createShelfHeads();
  const activity = createProgressActivity();

  type SourceDeps = Parameters<typeof readLibraryProfileSourceObservation>[0];
  function observeSource(deps: SourceDeps, subjectId: string) {
    return consumeSessionWork('source', sessionSourceWork(subjectId, true), () =>
      readLibraryProfileSourceObservation(deps, subjectId),
    );
  }
  async function verifyPreparedSource(
    deps: SourceDeps,
    subjectId: string,
    before: Awaited<ReturnType<typeof observeSource>>,
  ) {
    if (!before) return;
    const after = await observeSource(deps, subjectId);
    if (
      !after ||
      !sameLibraryProfileAnchor(before.anchor, after.anchor) ||
      before.source.kind !== after.source.kind ||
      (before.source.kind === 'supported' &&
        after.source.kind === 'supported' &&
        !sameLibraryProfilePin(before.source.pin, after.source.pin))
    )
      throw new ProgressConflictError();
  }
  function observePartition(client: Client, partition: number) {
    return consumeSessionWork('partition', sessionPartitionWork(partition), () => readPartition(client, partition));
  }
  function ensureHead(write: Parameters<typeof heads.ensure>[0], subjectId: string) {
    return consumeSessionWork(
      'head',
      sessionHeadWork({ route: write.route, account_id: write.accountId, subject_id: subjectId }),
      () => heads.ensure(write, subjectId),
    );
  }
  // Call after enterShelfWrite inside the fresh command. A Work and its version can have
  // different progress heads, but every start uses the same owner serialization row.
  async function requireNoOtherHistory(
    write: { client: Client; route: number; accountId: string },
    subjectId: string,
    versionSubjectId: string | null,
    excludeSessionId: string | null,
  ) {
    const ids = versionSubjectId && versionSubjectId !== subjectId ? [subjectId, versionSubjectId] : [subjectId];
    for (const id of ids) {
      const prior = await store.sessionHistory(write.client, write.route, write.accountId, id, excludeSessionId);
      if (prior.subjectHistory !== false || prior.versionHistory !== false) throw new ProgressConflictError();
    }
  }

  function touchActivity(write: Parameters<typeof activity.touch>[0], touch: Parameters<typeof activity.touch>[1]) {
    return consumeSessionWork(
      'activity',
      sessionActivityWork({
        route: write.route,
        account_id: write.accountId,
        subject_id: touch.subjectId,
        time: touch.time,
        completed: touch.completed,
      }),
      () => activity.touch(write, touch),
    );
  }

  function descriptor(profile: LibraryProfileDescriptor, session: Pick<ProgressSession, 'mode' | 'unit'>) {
    const unit = nativeProgressUnit(profile, session);
    if (!unit) throw new ProblemError('unsupported_library_profile');
    return unit;
  }

  async function admit(client: Client, owner: AccountActor): Promise<void> {
    const current = await readAccount(
      client,
      requireRoute(owner.accountId),
      owner.accountId,
      currentCommandWorkAssociation()?.access,
    );
    if (
      !current ||
      current.kind !== 'actor' ||
      current.state !== 'active' ||
      current.fenced ||
      !Number.isSafeInteger(owner.authnEpoch) ||
      owner.authnEpoch < 1 ||
      current.minimumAuthnEpoch > BigInt(owner.authnEpoch)
    ) {
      throw new GrantDeniedError();
    }
  }

  async function load(client: Client, owner: AccountActor, sessionId: string): Promise<ProgressSession> {
    const route = sameAccountRoute(owner.accountId, sessionId);
    const session = await store.readSession(client, route, sessionId);
    if (!session || session.accountId !== owner.accountId) throw new LibraryNotFoundError();
    return session;
  }

  async function startSession(
    actor: Actor,
    input: unknown,
    requestKey: string,
    expected?: ExpectedProgressBinding,
    archive?: ArchiveSessionStart,
  ) {
    const owner = account(actor, 'progress_session:create');
    const retained = retainSessionOperands(input);
    if (!retained || typeof retained !== 'object' || Array.isArray(retained)) throw new ProgressInvalidError('session');
    const { hostedSource: rawSource, onlyIfNoHistory, ...sessionInput } = retained as Record<string, unknown>;
    const hostedSource = Object.hasOwn(retained, 'hostedSource') ? validateHostedProgressSource(rawSource) : undefined;
    if (Object.hasOwn(retained, 'onlyIfNoHistory')) {
      if (onlyIfNoHistory !== true) throw new ProgressInvalidError('onlyIfNoHistory');
      account(owner, 'progress_session:list');
    }
    const parsed = valid(parseSessionCreate(sessionInput, 'syntax'));
    const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
    await admitComposedEntryProgress({ actor: owner, subjectId: parsed.subjectId, deadline });
    return runner.ownAccountPrepared(
      actor,
      {
        action: 'progress_session:create',
        kind: 'progress_session.start',
        sessionOperation: 'start',
        deadline,
        requestKey,
        input: {
          ...parsed,
          ...(onlyIfNoHistory === true ? { onlyIfNoHistory } : {}),
          ...(archive === undefined ? {} : { archive }),
          ...(hostedSource === undefined ? {} : { hostedSource }),
        },
        async prepare(attempt) {
          try {
            const deps = { pool, access, actor: owner, at: attempt.time, deadline };
            const observation = await observeSource(deps, parsed.subjectId),
              source = observation?.source ?? null;
            const versionObservation =
              parsed.versionSubjectId !== null && parsed.versionSubjectId !== parsed.subjectId
                ? await observeSource(deps, parsed.versionSubjectId)
                : observation;
            const version =
              parsed.versionSubjectId === null
                ? null
                : parsed.versionSubjectId === parsed.subjectId
                  ? source
                  : (versionObservation?.source ?? null);
            assertExpectedBinding(observation, expected);
            assertExpectedIdentity(versionObservation?.anchor, archive?.version ?? undefined);
            const admittedHostedSource =
              hostedSource && source?.kind === 'supported'
                ? await admitHostedProgressSource(owner, source.subjectId, hostedSource, deadline)
                : undefined;
            if (hostedSource && !admittedHostedSource) throw new LibraryNotFoundError();
            // Finish foreign preparation before the owning command checks out its connection.
            await verifyPreparedSource(deps, parsed.subjectId, observation);
            if (parsed.versionSubjectId !== null && parsed.versionSubjectId !== parsed.subjectId)
              await verifyPreparedSource(deps, parsed.versionSubjectId, versionObservation);
            return { source, version, admittedHostedSource };
          } catch (error) {
            return { error };
          }
        },
      },
      async (tx, command, prepared) => {
        if ('error' in prepared) throw prepared.error;
        const { source, version, admittedHostedSource } = prepared;
        if (!source || (parsed.versionSubjectId !== null && !version)) throw new LibraryNotFoundError();
        if (
          onlyIfNoHistory &&
          (source.subjectId !== parsed.subjectId ||
            (parsed.versionSubjectId !== null && version?.subjectId !== parsed.versionSubjectId))
        )
          throw new ProgressConflictError();
        if (source.kind !== 'supported') throw new ProblemError('unsupported_library_profile');
        const acceptedDescriptor = descriptor(source.profile, parsed);
        valid(parseSessionCreate(parsed, acceptedDescriptor));
        const meaningDescriptors = [{ mode: parsed.mode, descriptor: acceptedDescriptor }];
        for (const measure of parsed.additionalMeasures ?? []) {
          const unit = descriptor(source.profile, { mode: 'scalar_amount', unit: measure.unit });
          valid(parseProgressMeasureCreate(measure, unit));
          meaningDescriptors.push({ mode: 'scalar_amount', descriptor: unit });
        }
        const route = requireRoute(owner.accountId);
        const write = { client: tx, route, accountId: owner.accountId };
        await consumeSessionWork('shelf-owner', sessionShelfWork(route, owner.accountId, true), () =>
          enterShelfWrite(write),
        );
        await ensureHead(write, source.subjectId);
        if (onlyIfNoHistory) await requireNoOtherHistory(write, source.subjectId, version?.subjectId ?? null, null);
        const time = authoritativeTimeValue(command.time);
        const session = await store.insertSession(
          tx,
          route,
          {
            ...parsed,
            subjectId: source.subjectId,
            versionSubjectId: version?.subjectId ?? null,
            ...(admittedHostedSource === undefined ? {} : { hostedSource: admittedHostedSource }),
            id: newId(route),
            accountId: owner.accountId,
          },
          { transactionId: command.transactionId, time },
          source.pin,
          meaningDescriptors,
          archive?.sourceTimes,
        );
        await touchActivity(write, { subjectId: session.subjectId, time, completed: false });
        return { value: session, events: [event(session)] };
      },
    );
  }

  async function update(
    actor: Actor,
    sessionId: string,
    input: unknown,
    requestKey: string,
    action: ProgressAction | 'record' | 'reopen' | 'retire',
    expected?: ExpectedProgressBinding,
    archive?: { lastChangedAt: string; completedAt?: string },
  ) {
    const owner = account(actor, 'progress_session:update');
    const route = sameAccountRoute(owner.accountId, sessionId);
    const { value, guarded } = historyGuard(owner, input);
    if (guarded && action !== 'complete') throw new ProgressInvalidError('onlyIfNoOtherHistory');
    const { revision, record } = revisionInput(value);
    const measureId = action === 'record' && Object.hasOwn(record, 'measureId') ? record.measureId : undefined;
    if (measureId !== undefined && (typeof measureId !== 'string' || measureId.length < 1 || measureId.length > 64))
      throw new ProgressInvalidError('measureId');
    const recordValue = { ...record };
    delete recordValue.measureId;
    if (action !== 'record' && Object.keys(record).length)
      throw new ProgressInvalidError(Object.keys(record).sort()[0]!);
    const clearing = action === 'record' && isProgressClear(record);
    const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
    return runner.ownAccountPrepared(
      actor,
      {
        action: 'progress_session:update',
        kind: `progress_session.${action}`,
        sessionOperation: action,
        sessionPreparation:
          action === 'reopen' || action === 'retire' || Boolean(expected) || (action === 'record' && !clearing),
        deadline,
        requestKey,
        input: {
          sessionId,
          revision,
          ...record,
          ...(guarded && { onlyIfNoOtherHistory: true }),
          ...(archive ? { archive } : {}),
        },
        async prepare(attempt) {
          try {
            if (action === 'reopen' || action === 'retire' || (expected && (action !== 'record' || clearing))) {
              const session = await snapshot(owner, 'progress_session:update', (client) =>
                load(client, owner, sessionId),
              );
              const sourceDeps = { pool, access, actor: owner, at: attempt.time, deadline },
                observation = await observeSource(sourceDeps, session.subjectId),
                source = observation?.source ?? null;
              assertExpectedBinding(observation, expected);
              if (!source) throw new LibraryNotFoundError();
              // No new value is admitted. The original session identity and meaning stay intact,
              // including when the current profile no longer offers its unit.
              await verifyPreparedSource(sourceDeps, session.subjectId, observation);
              return { original: null, source, pin: null };
            }
            if (action !== 'record' || clearing) return { original: null, source: null, pin: null };
            // Release the owner snapshot before any source or Global connection is acquired.
            const fact = await snapshot(owner, 'progress_session:update', (client) =>
              store.readSessionFact(client, route, sessionId),
            );
            if (!fact || fact.session.accountId !== owner.accountId) throw new LibraryNotFoundError();
            const release = await consumeSessionWork(
              'original-release',
              sessionReleaseWork(fact.pin.releaseDigest),
              () =>
                requireLibraryDomain().identityDisclosure.readRelease(pool, fact.pin.releaseDigest, {
                  composed: false,
                }) as Promise<Release | null>,
            );
            const original = release && resolveLibraryProfilePin({ digest: fact.pin.releaseDigest, release }, fact.pin);
            if (!original) throw new ProblemError('unsupported_library_profile');
            const sourceDeps = { pool, access, actor: owner, at: attempt.time, deadline },
              observation = await observeSource(sourceDeps, fact.session.subjectId),
              source = observation?.source ?? null;
            assertExpectedBinding(observation, expected);
            await verifyPreparedSource(sourceDeps, fact.session.subjectId, observation);
            return { original, source, pin: fact.pin };
          } catch (error) {
            return { error };
          }
        },
      },
      async (tx, command, prepared) => {
        if ('error' in prepared) throw prepared.error;
        const observed = await load(tx, owner, sessionId);
        const write = { client: tx, route, accountId: owner.accountId };
        // Every session writer orders the shared subject head before the session point lock.
        await consumeSessionWork('shelf-owner', sessionShelfWork(route, owner.accountId, true), () =>
          enterShelfWrite(write),
        );
        await ensureHead(write, observed.subjectId);
        await sessionLockPlan({ route, session_id: sessionId }).run(tx);
        const fact = await store.readSessionFact(tx, route, sessionId);
        if (!fact || fact.session.accountId !== owner.accountId) throw new LibraryNotFoundError();
        const current = fact.session;
        if (current.state === 'retired') throw new LibraryNotFoundError();
        if (guarded) await requireNoOtherHistory(write, current.subjectId, current.versionSubjectId, sessionId);
        if (expected) {
          // Prepared profile and identity were checked against the reviewed binding before effects.
          // Record's original compatibility check remains below.
          if (!prepared.source || prepared.source.subjectId !== expected.subjectId) throw new ProblemError('conflict');
        }
        if (
          measureId !== undefined &&
          (current.mode !== 'scalar_amount' ||
            (measureId !== current.unit && !current.measures?.some((measure) => measure.unit === measureId)))
        )
          throw new ProgressInvalidError('measureId');
        if (action === 'record' && !clearing && !sameLibraryProfilePin(fact.pin, prepared.pin))
          throw new ProgressConflictError();
        if (current.revision !== revision) throw new ProgressConflictError();
        const context = { transactionId: command.transactionId, time: authoritativeTimeValue(command.time) };
        const changes: ProgressSessionUpdate = { ...current };
        let intent: unknown;
        if (clearing) {
          Object.assign(changes, await clearProgressValues(tx, route, current, measureId));
          intent = measureId === undefined ? { clear: true } : { measureId, clear: true };
        } else if (action === 'record') {
          const mode = measureId === undefined ? current.mode : 'scalar_amount';
          const unit = measureId ?? current.unit;
          if (!prepared.original) throw new ProblemError('unsupported_library_profile');
          const originalUnit = descriptor(prepared.original, { mode, unit });
          const recordContext = { unit, state: current.state };
          const parsed = valid(parseRecord(mode, recordValue, recordContext, originalUnit));
          const source = prepared.source;
          if (!source) throw new LibraryNotFoundError();
          if (source.kind !== 'supported') throw new ProblemError('unsupported_library_profile');
          const currentUnit = descriptor(source.profile, { mode, unit });
          if (!compatibleProgressUnits(originalUnit, currentUnit))
            throw new ProblemError('unsupported_library_profile');
          const admitted = parseRecord(mode, recordValue, recordContext, currentUnit);
          if (!admitted.ok) throw new ProblemError('unsupported_library_profile');
          intent = changeIntent(parsed, measureId);
          if ('amount' in parsed || 'locator' in parsed) {
            Object.assign(changes, valid(recordedProgressValues(current, parsed, measureId)));
          } else {
            const removed = 'remove' in parsed ? await store.removeUnits(tx, route, sessionId, parsed.remove) : 0;
            const added = 'add' in parsed ? await store.addUnits(tx, route, sessionId, parsed.add, context) : 0;
            changes.completedUnitCount = valid(nextUnitCount(current.completedUnitCount, added, removed));
          }
        } else if (action === 'reopen' || action === 'retire') {
          changes.state = valid(correctOccurrence(current.state, action));
          changes.completedAt = null;
          intent = { lifecycle: action, previousState: current.state, previousCompletedAt: current.completedAt };
        } else {
          changes.state = valid(transition(current.state, action));
          changes.completedAt = action === 'complete' ? (archive?.completedAt ?? context.time) : null;
        }
        const session = await store.updateSession(
          tx,
          route,
          sessionId,
          revision,
          changes,
          context,
          archive?.lastChangedAt,
        );
        if (!session) throw new ProgressConflictError();
        if (action === 'record' || action === 'reopen' || action === 'retire') {
          // The change records this command's audit time. It does not advance the recovered occurrence timeline.
          if (archive) intent = { ...(intent as Record<string, unknown>), archiveRecovery: true };
          await store.appendChange(tx, route, sessionId, session.revision, intent, context);
        }
        // Corrections leave the current shelf and holdings untouched. Native source hooks
        // invalidate derived membership; they do not rewrite an independent Library entry.
        if (action !== 'reopen' && action !== 'retire')
          await touchActivity(write, {
            subjectId: session.subjectId,
            time: context.time,
            completed: action === 'complete',
          });
        return { value: session, events: [event(session)] };
      },
    );
  }

  const recordProgress = (
    actor: Actor,
    sessionId: string,
    input: unknown,
    requestKey: string,
    expected?: ExpectedProgressBinding,
    archive?: { lastChangedAt: string },
  ) => update(actor, sessionId, input, requestKey, 'record', expected, archive);
  const completeSession = (
    actor: Actor,
    sessionId: string,
    input: unknown,
    requestKey: string,
    expected?: ExpectedProgressBinding,
    archive?: { lastChangedAt: string; completedAt: string },
  ) => update(actor, sessionId, input, requestKey, 'complete', expected, archive);
  const abandonSession = (
    actor: Actor,
    sessionId: string,
    input: unknown,
    requestKey: string,
    expected?: ExpectedProgressBinding,
    archive?: { lastChangedAt: string },
  ) => update(actor, sessionId, input, requestKey, 'abandon', expected, archive);
  const reopenSession = (actor: Actor, sessionId: string, input: unknown, requestKey: string) =>
    update(actor, sessionId, input, requestKey, 'reopen');
  const retireSession = (actor: Actor, sessionId: string, input: unknown, requestKey: string) =>
    update(actor, sessionId, input, requestKey, 'retire');

  async function snapshot<T>(
    actor: Actor,
    action: string,
    body: (client: Client, owner: AccountActor) => Promise<T>,
  ): Promise<T> {
    const owner = account(actor, action);
    const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
    await checkMainRead(pool, owner, deadline, true);
    const result = await consumeSessionWork('snapshot', sessionSnapshotWork(owner.accountId), () =>
      withBoundedReadOnlyTransaction(
        pool,
        deadline,
        async (client) => {
          await admit(client, owner);
          return body(client, owner);
        },
        boundedSessionReadOptions(),
      ),
    );
    await checkMainRead(pool, owner, deadline, true);
    return result;
  }

  const readSession = (actor: Actor, sessionId: string) => {
    const owner = account(actor, 'progress_session:read');
    return sessionReadOperationPlan('read', owner.accountId, { targetId: sessionId }).run(() =>
      snapshot(owner, 'progress_session:read', (client) => load(client, owner, sessionId)),
    );
  };

  const inspectSession = (actor: Actor, sessionId: string) => {
    const owner = account(actor, 'progress_session:read');
    return sessionReadOperationPlan('inspect', owner.accountId, { targetId: sessionId }).run(() =>
      snapshot(owner, 'progress_session:read', async (client) => {
        const route = sameAccountRoute(owner.accountId, sessionId);
        const fact = await store.readSessionFact(client, route, sessionId);
        if (!fact || fact.session.accountId !== owner.accountId) throw new LibraryNotFoundError();
        return fact;
      }),
    );
  };

  const readSessionJournal = (actor: Actor, sessionId: string) => {
    const owner = account(actor, 'progress_session:read');
    return sessionReadOperationPlan('journal-read', owner.accountId, { targetId: sessionId }).run(() =>
      snapshot(owner, 'progress_session:read', async (client) => {
        const route = sameAccountRoute(owner.accountId, sessionId);
        const journal = await store.readSessionJournal(client, route, owner.accountId, sessionId);
        if (!journal) throw new LibraryNotFoundError();
        return journal;
      }),
    );
  };

  async function patchSessionJournal(
    actor: Actor,
    sessionId: string,
    input: unknown,
    requestKey: string,
    admission?: ProgressSessionJournalAdmission,
  ) {
    const owner = account(actor, 'progress_session:update');
    const route = sameAccountRoute(owner.accountId, sessionId);
    const { value, guarded } = historyGuard(owner, input);
    const parsed = parseProgressSessionJournalPatch(value);
    if (!parsed.ok) throw new ProgressInvalidError(parsed.field);
    const patch = parsed.value;
    return runner.ownAccountPrepared(
      actor,
      {
        action: 'progress_session:update',
        kind: 'progress_session.journal',
        sessionOperation: 'journal',
        deadline: deadlineFor(WORK_STEP_DEADLINE_MS),
        requestKey,
        // Retain the public receipt shape. Private import admission is execution
        // evidence, not part of the caller's journal command identity.
        input: { sessionId, patch, admission: null, ...(guarded && { onlyIfNoOtherHistory: true }) },
        async prepare() {
          try {
            await admission?.prepare?.();
            return {};
          } catch (error) {
            return { error };
          }
        },
      },
      async (tx, _command, prepared) => {
        if ('error' in prepared) throw prepared.error;
        const write = { client: tx, route, accountId: owner.accountId };
        if (guarded)
          await consumeSessionWork('shelf-owner', sessionShelfWork(route, owner.accountId, true), () =>
            enterShelfWrite(write),
          );
        if (admission || guarded) {
          await sessionLockPlan({ route, session_id: sessionId }).run(tx);
          const fact = await store.readSessionFact(tx, route, sessionId);
          if (!fact || fact.session.accountId !== owner.accountId || fact.session.state === 'retired')
            throw new LibraryNotFoundError();
          if (guarded) {
            if (fact.session.state !== 'completed') throw new ProgressConflictError();
            await requireNoOtherHistory(write, fact.session.subjectId, fact.session.versionSubjectId, sessionId);
          }
        }
        await admission?.assert(tx);
        const current = await store.lockSessionJournal(tx, route, owner.accountId, sessionId);
        if (!current) throw new LibraryNotFoundError();
        if (current.revision !== patch.revision) throw new ProgressConflictError();

        const next = applyJournalPatch(current, patch);
        const requestedAssessmentPresence = Object.hasOwn(patch, 'assessment')
          ? patch.assessment === null
            ? ('explicit_null' as const)
            : ('value' as const)
          : undefined;
        const unchanged =
          sameJournalValues(current, next) &&
          (requestedAssessmentPresence ?? current.assessmentPresence) === current.assessmentPresence;
        if (unchanged) return noEffect({ sessionId, revision: current.revision, changed: false });
        if (current.revision >= 2_147_483_646) throw new ProgressConflictError();

        const updated = await store.updateSessionJournal(
          tx,
          route,
          owner.accountId,
          sessionId,
          current.revision,
          next,
          requestedAssessmentPresence,
        );
        if (!updated) throw new ProgressConflictError();
        return {
          value: { sessionId, revision: updated.revision, changed: true },
          events: [event({ accountId: owner.accountId, id: sessionId })],
        };
      },
    );
  }

  /** Presentation owns no stored state. Rendering runs between released reads and final native checks. */
  async function readPresentedSession<T>(
    actor: Actor,
    sessionId: string,
    render: (
      session: ProgressSession,
      presentation: ProgressPresentation,
      disclosure: { subject: boolean; versionSubject: boolean },
      measurePresentations: readonly ProgressMeasurePresentation[],
      hostedSource: HostedProgressSource | undefined,
    ) => Promise<T>,
    {
      includeHostedSource = false,
      languages = [],
    }: { includeHostedSource?: boolean; languages?: readonly string[] } = {},
  ): Promise<T> {
    const owner = account(actor, 'progress_session:read');
    const route = sameAccountRoute(owner.accountId, sessionId);
    const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
    return sessionReadOperationPlan('presentation', owner.accountId, { targetId: sessionId }).run(() =>
      withRequestDeadline(deadline, () =>
        within(deadline, async () => {
          async function time() {
            return consumeSessionWork('read-time', sessionReadTimeWork(), () =>
              withBoundedReadConnection(
                pool,
                deadline,
                (client) => mintReadTime(client, clock),
                boundedSessionReadOptions(),
              ),
            );
          }
          async function observed() {
            // Use the same private owner authority as readSession: client scope,
            // current native account, and the occurrence's exact owning account.
            return snapshot(owner, 'progress_session:read', async (client) => {
              const bounded = deadlineClient(client, deadline);
              const partition = await observePartition(bounded, partitionOf(route));
              if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
                throw new ProblemError('partition_unavailable');
              const fact = await store.readSessionFact(bounded, route, sessionId);
              if (!fact || fact.session.accountId !== owner.accountId) throw new LibraryNotFoundError();
              return { fact, epoch: partition.epoch };
            });
          }
          const at = await time();
          try {
            const before = await observed();
            const prepared = await prepareProgressPresentation(
              { pool, access, actor: owner, at, deadline },
              before.fact,
              languages,
            );
            const savedSource = before.fact.hostedSource;
            let hostedSource: HostedProgressSource | undefined;
            if (includeHostedSource && savedSource && prepared.disclosure.subject) {
              try {
                const admitted = await admitHostedProgressSource(
                  owner,
                  before.fact.session.subjectId,
                  savedSource,
                  deadline,
                );
                if (admitted && admitted.bodyLanguage === savedSource.bodyLanguage) hostedSource = savedSource;
              } catch (error) {
                if (!(error instanceof GrantDeniedError) && classifyUnavailability(error) === undefined) throw error;
              }
            }
            const result = await consumeSessionWork(
              'presentation',
              sessionPresentationWork(before.fact.session.measures?.length ?? 1),
              () =>
                render(
                  before.fact.session,
                  prepared.presentation,
                  prepared.disclosure,
                  prepared.measurePresentations,
                  hostedSource,
                ),
            );
            const finalTime = await time();
            try {
              await prepared.verify(finalTime);
              const after = await observed();
              if (before.epoch !== after.epoch || JSON.stringify(before.fact) !== JSON.stringify(after.fact))
                throw new ProgressConflictError();
            } finally {
              releaseOperationalTime(finalTime);
            }
            return result;
          } finally {
            releaseOperationalTime(at);
          }
        }),
      ),
    );
  }

  async function page<T>(
    client: Client,
    owner: AccountActor,
    options: Page,
    operation: string,
    parameters: Record<string, string>,
    validAfter: (keys: CursorKey[]) => boolean,
    fetch: (after: CursorKey[] | null, limit: number) => Promise<T[]>,
    keyOf: (row: T) => CursorKey[],
  ) {
    const size = options.limit ?? 20;
    const binding: CursorBinding = { operation, parameters: { accountId: owner.accountId, ...parameters } };
    const partition = await observePartition(client, partitionOf(requireRoute(owner.accountId)));
    let after: CursorKey[] | null = null;
    if (options.cursor !== undefined) {
      const cursor = decodeCursor(tokens, binding, options.cursor);
      if (!cursor.ok || !validAfter(cursor.after)) throw new ProblemError('invalid_cursor');
      if (cursor.epoch !== partition?.epoch) throw new ProblemError('stale_cursor');
      after = cursor.after;
    }
    const rows = await fetch(after, Math.min(100, size + 1));
    const shown = rows.slice(0, size);
    const last = shown.at(-1);
    const more = rows.length > size || (size === 100 && last !== undefined && (await fetch(keyOf(last), 1)).length > 0);
    return {
      rows: shown,
      partitionEpoch: partition?.epoch ?? null,
      next:
        more && last !== undefined && partition
          ? encodeCursor(tokens, binding, { epoch: partition.epoch, after: keyOf(last) })
          : null,
    };
  }

  async function listSessions(
    actor: Actor,
    subjectId: string,
    options: Page & { checkHistory?: 'VERSION'; presentation?: 'FULL' } = {},
  ) {
    requireRoute(subjectId);
    const owner = account(actor, 'progress_session:list');
    options = retainSessionOperands(options);
    const size = options.limit ?? 20;
    if (!Number.isInteger(size) || size < 1 || size > 100) throw new ProgressInvalidError('limit');
    return sessionReadOperationPlan('subject-page', owner.accountId, { targetId: subjectId, ...options }).run(() =>
      snapshot(owner, 'progress_session:list', async (client) => {
        const route = requireRoute(owner.accountId);
        const result = await page(
          client,
          owner,
          options,
          'progress_session.list',
          { subjectId },
          (keys) =>
            keys.length === 2 &&
            typeof keys[0] === 'string' &&
            Number.isFinite(Date.parse(keys[0])) &&
            typeof keys[1] === 'string' &&
            routeOf(keys[1]) === routeOf(owner.accountId),
          (after, limit) =>
            store.pageSessionsWithCursor(client, route, owner.accountId, subjectId, {
              after: after ? { startedAt: after[0] as string, sessionId: after[1] as string } : null,
              limit,
              ...(options.presentation === 'FULL' && { presentation: options.presentation }),
            }),
          (row) => [row.cursorStartedAt, row.session.id],
        );
        const history =
          options.checkHistory === 'VERSION'
            ? await store.sessionHistory(client, route, owner.accountId, subjectId, null)
            : null;
        return {
          sessions: result.rows.map(({ session }) => session),
          next: result.next,
          ...(history && { hasVersionHistory: history.versionHistory !== false }),
          ...(options.presentation === 'FULL' && {
            discovery: {
              generation: await store.progressDiscoveryGeneration(client, route, owner.accountId),
              partitionEpoch: result.partitionEpoch,
              // Keep private pins off the session DTO and exclude any lookahead from presentation.
              facts: result.rows.map(({ session, libraryProfilePin }) => ({
                session,
                profilePin: decodeLibraryProfilePin(libraryProfilePin),
              })),
            },
          }),
        };
      }),
    );
  }

  async function listOwnerSessions(actor: Actor, filter: store.ProgressDiscoveryFilter, options: Page = {}) {
    const owner = account(actor, 'progress_session:list');
    options = retainSessionOperands(options);
    const size = options.limit ?? 20;
    if (!Number.isInteger(size) || size < 1 || size > 50) throw new ProgressInvalidError('limit');
    filter = retainSessionOperands(filter);
    return sessionReadOperationPlan('owner-page', owner.accountId, { ...filter, ...options }).run(() =>
      snapshot(owner, 'progress_session:list', async (client) => {
        const route = requireRoute(owner.accountId);
        const generation = await store.progressDiscoveryGeneration(client, route, owner.accountId);
        const predicate = JSON.stringify({
          subjectId: filter.subjectId ?? null,
          state: filter.state ?? null,
          mode: filter.mode ?? null,
          profileId: filter.profileId ?? null,
        });
        const binding: CursorBinding = {
          operation: 'progress_session.discovery',
          parameters: {
            accountId: owner.accountId,
            authnEpoch: owner.authnEpoch,
            origin: options.origin ?? '',
            language: options.language ?? '',
            order: 'started_at_desc_session_id_asc',
            predicate,
          },
        };
        const partition = await observePartition(client, partitionOf(route));
        let after: store.ProgressDiscoveryAfter | null = null;
        if (options.cursor !== undefined) {
          const cursor = decodeCursor(tokens, binding, options.cursor);
          if (!cursor.ok) throw new ProblemError(cursor.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
          if (cursor.epoch !== partition?.epoch) throw new ProblemError('stale_cursor');
          if (
            cursor.after.length !== 3 ||
            cursor.after[0] !== generation ||
            typeof cursor.after[1] !== 'string' ||
            !Number.isFinite(Date.parse(cursor.after[1])) ||
            typeof cursor.after[2] !== 'string' ||
            routeOf(cursor.after[2]) !== route
          )
            throw new ProblemError(cursor.after[0] === generation ? 'invalid_cursor' : 'stale_cursor');
          after = { startedAt: cursor.after[1], sessionId: cursor.after[2] };
        }
        const rows = await store.pageProgressDiscovery(client, route, owner.accountId, filter, after, size + 1);
        const shown = rows.slice(0, size);
        const last = shown.at(-1);
        return {
          sessions: shown,
          generation,
          partitionEpoch: partition?.epoch ?? null,
          next:
            rows.length > size && last !== undefined && partition
              ? encodeCursor(tokens, binding, {
                  epoch: partition.epoch,
                  after: [generation, last.cursorStartedAt, last.session.id],
                })
              : null,
        };
      }),
    );
  }

  async function verifyOwnerDiscoveryCurrent(actor: Actor, generation: string, partitionEpoch: number | null) {
    const owner = account(actor, 'progress_session:list');
    return sessionReadOperationPlan('owner-current', owner.accountId, {}).run(() =>
      snapshot(owner, 'progress_session:list', async (client) => {
        const route = requireRoute(owner.accountId);
        const currentGeneration = await store.progressDiscoveryGeneration(client, route, owner.accountId);
        const partition = await observePartition(client, partitionOf(route));
        if (currentGeneration !== generation || (partition?.epoch ?? null) !== partitionEpoch)
          throw new ProblemError('stale_cursor');
      }),
    );
  }

  async function listUnits(actor: Actor, sessionId: string, options: Page = {}) {
    const owner = account(actor, 'progress_session:read');
    options = retainSessionOperands(options);
    const size = options.limit ?? 20;
    if (!Number.isInteger(size) || size < 1 || size > 100) throw new ProgressInvalidError('limit');
    return sessionReadOperationPlan('unit-page', owner.accountId, { targetId: sessionId, ...options }).run(() =>
      snapshot(owner, 'progress_session:read', async (client) => {
        const session = await load(client, owner, sessionId);
        const result = await page(
          client,
          owner,
          options,
          'progress_session.units',
          { sessionId },
          (keys) => keys.length === 1 && typeof keys[0] === 'string' && keys[0].length > 0 && keys[0].length <= 128,
          (after, limit) =>
            store.pageUnits(client, requireRoute(owner.accountId), session.id, {
              after: after ? { unitId: after[0] as string } : null,
              limit,
            }),
          (row) => [row.unitId],
        );
        return { units: result.rows, next: result.next };
      }),
    );
  }

  async function listChanges(actor: Actor, sessionId: string, options: Page & { afterRevision?: number } = {}) {
    const owner = account(actor, 'progress_session:read');
    options = retainSessionOperands(options);
    const size = options.limit ?? 20;
    if (!Number.isInteger(size) || size < 1 || size > 100) throw new ProgressInvalidError('limit');
    const { afterRevision } = options;
    if (
      afterRevision !== undefined &&
      (!Number.isInteger(afterRevision) || afterRevision < 1 || afterRevision > 2_147_483_646)
    )
      throw new ProgressInvalidError('afterRevision');
    return sessionReadOperationPlan('change-page', owner.accountId, { targetId: sessionId, ...options }).run(() =>
      snapshot(owner, 'progress_session:read', async (client) => {
        const session = await load(client, owner, sessionId);
        const result = await page(
          client,
          owner,
          options,
          'progress_session.changes',
          { sessionId, ...(afterRevision !== undefined && { afterRevision: String(afterRevision) }) },
          (keys) =>
            keys.length === 1 &&
            typeof keys[0] === 'number' &&
            Number.isSafeInteger(keys[0]) &&
            keys[0] > 0 &&
            keys[0] <= 2_147_483_647,
          (after, limit) => {
            const changeNo = after ? (after[0] as number) : afterRevision;
            return store.pageChanges(client, requireRoute(owner.accountId), session.id, {
              after: changeNo === undefined ? null : { changeNo },
              limit,
            });
          },
          (row) => [row.changeNo],
        );
        return { changes: result.rows, next: result.next };
      }),
    );
  }

  return {
    startSession,
    recordProgress,
    completeSession,
    abandonSession,
    reopenSession,
    retireSession,
    readSession,
    inspectSession,
    readSessionJournal,
    patchSessionJournal,
    readPresentedSession,
    listSessions,
    listOwnerSessions,
    verifyOwnerDiscoveryCurrent,
    listUnits,
    listChanges,
  };
}
