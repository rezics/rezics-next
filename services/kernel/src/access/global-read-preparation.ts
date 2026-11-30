import type { Access, AccessContext, Actor, Resource } from '../request/access.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { accessEvidenceDeadline } from './evidence-deadline.ts';
import type { ResourceEligibility } from './eligibility.ts';

type Clock = { at: string; databaseAt: string | undefined; observedAt: number };
type Inputs = {
  deadline: number;
  context?: { kind: string };
  clock?: Clock;
  clockRead?: Promise<Clock | undefined>;
  subjectPoint?: { databaseAt: string; observedAt: number };
};
type Page = {
  actor: Actor;
  pool: AccessContext['pool'];
  deadline: number;
  owner?: Access;
  inputs?: Inputs;
};
const pages = new WeakMap<ResourceEligibility, Page>();
const preparations = new WeakMap<AccessContext['pool'], Inputs>();
const subjectTokens = new WeakSet<ResourceEligibility>();
const subjectWindows = new AsyncLocalStorage<{
  tokens: WeakSet<ResourceEligibility>;
  groups: WeakMap<Access, WeakMap<AccessContext['pool'], Map<string, Inputs>>>;
}>();

/** Only siblings of one composed native read can join the same opening observation. */
export function withPageSubjectPreparations<T>(read: () => T): T {
  return subjectWindows.run({ tokens: new WeakSet(), groups: new WeakMap() }, read);
}

export function pageSubjectEligibility(token: ResourceEligibility): ResourceEligibility {
  subjectTokens.add(token);
  subjectWindows.getStore()?.tokens.add(token);
  return token;
}

/** These two distinct capabilities may share only their preparatory native inputs. */
export function pairGlobalReadPreparation(
  actor: Actor,
  { pool, deadline }: AccessContext,
  presentation: ResourceEligibility,
  subjects: ResourceEligibility,
) {
  if (actor.kind !== 'anonymous') return;
  const page = { actor, pool, deadline };
  pages.set(presentation, page);
  pages.set(subjects, page);
}

export function bindGlobalReadPreparation(
  owner: Access,
  actor: Actor,
  resource: Resource,
  original: AccessContext,
  bounded: AccessContext,
) {
  // Only a facade private to this preparation can carry a native observation.
  if (bounded.pool === original.pool) return;
  const window = subjectWindows.getStore();
  if (
    window &&
    resource.eligibility &&
    window.tokens.has(resource.eligibility) &&
    actor.kind === 'anonymous' &&
    bounded.deadline === original.deadline
  ) {
    let pools = window.groups.get(owner);
    if (!pools) window.groups.set(owner, (pools = new WeakMap()));
    let peers = pools.get(original.pool);
    if (!peers) pools.set(original.pool, (peers = new Map()));
    const key = JSON.stringify([resource.route, resource.id, original.deadline]);
    let inputs = peers.get(key);
    if (!inputs) {
      inputs = { deadline: accessEvidenceDeadline(original.deadline) };
      peers.set(key, inputs);
      const group = peers;
      setImmediate(() => group.delete(key));
    }
    preparations.set(bounded.pool, inputs);
    return;
  }
  const page = resource.eligibility && pages.get(resource.eligibility);
  if (!page && resource.eligibility && subjectTokens.has(resource.eligibility) && actor.kind === 'anonymous') {
    preparations.set(bounded.pool, { deadline: accessEvidenceDeadline(bounded.deadline) });
    return;
  }
  if (
    !page ||
    actor !== page.actor ||
    original.pool !== page.pool ||
    original.deadline !== page.deadline ||
    bounded.deadline !== page.deadline ||
    (page.owner && page.owner !== owner)
  )
    return;
  page.owner = owner;
  if (!page.inputs || Date.now() >= page.inputs.deadline)
    page.inputs = { deadline: accessEvidenceDeadline(page.deadline) };
  // The factory creates a new bounded pool facade for each preparation.
  preparations.set(bounded.pool, page.inputs);
}

export function globalReadPreparation(pool: AccessContext['pool']) {
  return preparations.get(pool);
}
