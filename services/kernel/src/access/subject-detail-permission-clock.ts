import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool } from 'pg';
import type { AccessCheck, AccessClient, AccessContext, Actor, Resource } from '../request/access.ts';
import { AccessUnavailableError, requireAccessDeadline } from './unavailable.ts';
import { hasDeadlinePoolCheckout, withDeadlineClientOrigin } from './deadline.ts';
import type { ResourceEligibility, ResourceEligibilityPrepareContext } from './eligibility.ts';

type Sample = Readonly<{ databaseAt: string; observedAt: number }>;
type Observation = Readonly<Sample & { deadline: number }>;
declare const requestClock: unique symbol;
export type SubjectDetailPermissionClock = Readonly<{ [requestClock]: true }>;

type DetailClock = {
  pool: Pool;
  actor: Actor;
  subject: string;
  deadline: number;
  eligibility?: ResourceEligibility;
  observed?: Observation;
  holder?: Observation;
  publicBook?: boolean;
};
const clocks = new WeakMap<SubjectDetailPermissionClock, DetailClock>();
const readClock = new AsyncLocalStorage<SubjectDetailPermissionClock>();

export function createSubjectDetailPermissionClock(pool: Pool, actor: Actor, subject: string, deadline: number) {
  const handle = Object.freeze({}) as SubjectDetailPermissionClock;
  clocks.set(handle, { pool, actor, subject, deadline });
  return handle;
}

function bound(clock: DetailClock, pool: Pool, actor: Actor, deadline: number) {
  return (
    actor === clock.actor &&
    actor.kind === 'anonymous' &&
    deadline <= clock.deadline &&
    (pool === clock.pool || Object.prototype.isPrototypeOf.call(clock.pool, pool))
  );
}

/** A holder retry or a redirect invalidates the previous sample before further preparation. */
export function bindSubjectDetailPermissionClock(
  handle: SubjectDetailPermissionClock,
  eligibility: ResourceEligibility,
  subject: string,
) {
  const clock = clocks.get(handle);
  if (!clock) return;
  delete clock.observed;
  delete clock.holder;
  delete clock.publicBook;
  if (subject === clock.subject) clock.eligibility = eligibility;
  else delete clock.eligibility;
}

export function captureSubjectDetailPermissionClock(
  handle: SubjectDetailPermissionClock,
  eligibility: ResourceEligibility,
  context: ResourceEligibilityPrepareContext,
) {
  const clock = clocks.get(handle);
  const { actor, pool, resource, deadline } = context;
  if (
    !clock ||
    clock.eligibility !== eligibility ||
    context.work ||
    context.time ||
    context.action !== 'subject:read' ||
    resource.id !== clock.subject ||
    !bound(clock, pool, actor, deadline)
  )
    return;
  return {
    // The deadline wrapper forwards checkout to its own native pool.
    // An alternate transport keeps its own eligibility read.
    pool:
      pool === clock.pool ||
      (Object.getPrototypeOf(pool) === clock.pool &&
        (pool.connect === clock.pool.connect || hasDeadlinePoolCheckout(pool, clock.pool)))
        ? clock.pool
        : undefined,
    record(databaseAt: string, observedAt: number, publicBook: boolean) {
      if (clock.eligibility === eligibility && Number.isFinite(Date.parse(databaseAt))) {
        clock.observed = { databaseAt, observedAt, deadline };
        clock.publicBook = publicBook;
      }
    },
  };
}

export function withSubjectDetailPermissionClock<T>(handle: SubjectDetailPermissionClock | undefined, run: () => T) {
  return handle ? readClock.run(handle, run) : run();
}

function currentSample(observation: Observation | undefined) {
  if (!observation) return;
  const now = Date.now();
  return now >= observation.observedAt && now < observation.deadline ? observation : undefined;
}

function recorded(sample: Sample | undefined, clock: (() => Date) | undefined) {
  if (!sample || !clock) return;
  const configured = clock();
  if (!Number.isFinite(configured.getTime())) throw new TypeError('Invalid command clock');
  return { databaseAt: sample.databaseAt, observedAt: sample.observedAt, at: configured.toISOString() };
}

/** Consume only the observation of this exact holder preparation. */
export function subjectDetailHolderPermissionTime(
  context: AccessContext,
  actor: Actor,
  resource: Resource,
  deadline: number,
  time: (() => Date) | undefined,
) {
  const handle = readClock.getStore();
  const clock = handle && clocks.get(handle);
  if (
    !clock?.eligibility ||
    clock.eligibility !== resource.eligibility ||
    clock.subject !== resource.id ||
    !bound(clock, context.pool, actor, deadline)
  )
    return;
  const sample = currentSample(clock.observed);
  delete clock.observed;
  if (sample?.deadline !== deadline) return;
  const result = recorded(sample, time);
  if (result) clock.holder = sample;
  return result;
}

/** An ordinary batch keeps its own TTL and final transaction instant. */
export function subjectDetailBatchPermissionTime(
  context: AccessContext,
  actor: Actor,
  deadline: number,
  time: (() => Date) | undefined,
) {
  const handle = readClock.getStore();
  const clock = handle && clocks.get(handle);
  if (!clock || !bound(clock, context.pool, actor, deadline)) return;
  const sample = currentSample(clock.holder);
  delete clock.holder;
  return recorded(sample, time);
}

// A prepared ordinary check can consume its exact holder's statement clock
// once. No authorization result, body or client survives the callback.
const bookChecks = new WeakMap<object, { clock: DetailClock; eligibility: ResourceEligibility; check: AccessCheck }>();
const holderReads = new WeakMap<ResourceEligibility, { owns(client: AccessClient): boolean; at: number }>();

export function bindBookDetailCheck(handle: SubjectDetailPermissionClock, check: AccessCheck) {
  const clock = clocks.get(handle);
  if (clock?.publicBook && clock.eligibility && currentSample(clock.holder))
    bookChecks.set(check, { clock, eligibility: clock.eligibility, check });
}

export function takeBookDetailCheck(check: object, pool: Pool, subject: string) {
  const entry = bookChecks.get(check);
  if (!entry) return;
  bookChecks.delete(check);
  const { clock, eligibility } = entry;
  const sample = currentSample(clock.holder);
  if (clock.pool !== pool || clock.subject !== subject || clock.eligibility !== eligibility || !sample) return;
  let used = false;
  return async (client: AccessClient, at: string) => {
    requireAccessDeadline(clock.deadline);
    const observed = Date.parse(at);
    if (used || !Number.isFinite(observed) || clock.eligibility !== eligibility || clock.holder !== sample)
      return false;
    used = true;
    // The prepared evidence can expire while the holder statement is running,
    // before the longer HTTP deadline. Match the ordinary Access deadline path.
    if (!currentSample(sample)) throw new AccessUnavailableError('deadline');
    return withDeadlineClientOrigin(client, async (owns) => {
      holderReads.set(eligibility, { owns, at: observed });
      try {
        return await entry.check(client);
      } finally {
        holderReads.delete(eligibility);
      }
    });
  };
}

export function bookDetailObservation(client: AccessClient, eligibility: ResourceEligibility | undefined) {
  const observation = eligibility && holderReads.get(eligibility);
  return observation?.owns(client) ? observation.at : undefined;
}
