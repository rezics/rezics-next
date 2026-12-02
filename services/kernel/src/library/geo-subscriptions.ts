import type { GeoWindow } from '@rezics/geo-contract';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import type { KernelClock } from '../clock.ts';
import {
  authoritativeTimeValue,
  noEffect,
  type CommandAttempt,
  type CommandResult,
  type CommandTransaction,
} from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { newId, routeOf } from '../route/route.ts';
import { workStepDeadline } from './collection-command-work.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { GEO_SUBSCRIPTION_CHANGED } from './geo-subscription-events.ts';
import {
  deleteGeoSubscription,
  insertGeoSubscription,
  listGeoSubscriptions,
  readGeoSubscription,
  reviseGeoSubscription,
  type GeoSubscription,
} from './geo-subscription-store.ts';

export type { GeoSubscription } from './geo-subscription-store.ts';

type RadiusWindow = Extract<GeoWindow, { kind: 'radius' }>;

export type GeoSubscriptionCondition =
  | Readonly<{ kind: 'area'; areaSubjectId: string }>
  | Readonly<Omit<RadiusWindow, 'center'> & { center: Readonly<RadiusWindow['center']> }>;

export type GeoSubscriptionState = 'active' | 'paused';
export type GeoSubscriptionReceipt = Readonly<{
  id: string;
  revision: number;
  state: GeoSubscriptionState | 'deleted';
}>;

type Versioned = Readonly<{ id: string; expectedRevision: number }>;
type Create = Readonly<{ condition: GeoSubscriptionCondition; state?: GeoSubscriptionState }>;
type Edit = Versioned & Readonly<{ condition?: GeoSubscriptionCondition; state?: GeoSubscriptionState }>;

export type GeoSubscriptionGrant<Evidence = undefined> = Readonly<{
  action: string;
  read(actor: AccountActor, deadline: number): Promise<void>;
  prepare?(actor: AccountActor, attempt: CommandAttempt, deadline: number): Promise<Evidence>;
  authorize(
    tx: CommandTransaction,
    actor: AccountActor,
    attempt: CommandAttempt,
    evidence: Evidence | undefined,
    deadline: number,
  ): Promise<void>;
}>;

type Options<Evidence> = Readonly<{
  pool: Pool;
  access: Access;
  clock?: KernelClock;
  grant: GeoSubscriptionGrant<Evidence>;
  normalizeCondition(condition: unknown): GeoSubscriptionCondition;
  prepareCondition?(actor: AccountActor, condition: GeoSubscriptionCondition, deadline: number): Promise<void>;
}>;

function ownerOf(actor: Actor) {
  if (actor.kind !== 'account') throw new ProblemError('authentication_required');
  const route = routeOf(actor.accountId);
  if (route === null) throw new ProblemError('not_found');
  return { actor, route, accountId: actor.accountId };
}

function stateOf(state: GeoSubscriptionState): GeoSubscriptionState {
  if (state !== 'active' && state !== 'paused') throw new ProblemError('invalid_request');
  return state;
}

function versionFor(owner: ReturnType<typeof ownerOf>, input: Versioned): Versioned {
  if (routeOf(input.id) !== owner.route) throw new ProblemError('not_found');
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 1 || input.expectedRevision > 2147483647)
    throw new ProblemError('invalid_request');
  return { id: input.id, expectedRevision: input.expectedRevision };
}

function change(accountId: string, value: GeoSubscriptionReceipt) {
  return {
    value,
    events: [
      {
        type: GEO_SUBSCRIPTION_CHANGED,
        subject: accountId,
        data: { subscriptionId: value.id, revision: value.revision, state: value.state },
      },
    ],
  };
}

/** Account-owned settings. Only the source store retains the normalized window. */
export function createGeoSubscriptionCommands<Evidence>({
  pool,
  access,
  clock,
  grant,
  normalizeCondition,
  prepareCondition,
}: Options<Evidence>) {
  const runner = createLibraryCommandRunner({ pool, access, ...(clock ? { clock } : {}) });
  type Owner = ReturnType<typeof ownerOf>;
  type ConditionSource = () => GeoSubscriptionCondition | undefined | Promise<GeoSubscriptionCondition | undefined>;
  type ConditionPreparation = Readonly<{ checked: boolean; failure: ProblemError | null }>;
  type Mutation = (
    tx: CommandTransaction,
    at: string,
    condition: ConditionPreparation,
  ) => Promise<CommandResult<GeoSubscriptionReceipt>>;

  function mutate(
    owner: Owner,
    input: object,
    kind: 'create' | 'update' | 'remove',
    requestKey: string,
    deadline: number,
    body: Mutation,
    proposedCondition?: ConditionSource,
  ) {
    return runner.ownAccountPrepared(
      owner.actor,
      {
        action: grant.action,
        kind: `library.geo-subscription.${kind}`,
        requestKey,
        input,
        deadline,
        async prepare(attempt) {
          const evidence = await grant.prepare?.(owner.actor, attempt, deadline);
          const unchecked = { evidence, condition: { checked: false, failure: null } };
          if (!prepareCondition || !proposedCondition) return unchecked;
          const condition = await proposedCondition();
          if (!condition) return unchecked;
          try {
            await prepareCondition(owner.actor, condition, deadline);
          } catch (error) {
            if (
              !(error instanceof ProblemError) ||
              (error.code !== 'not_found' && error.code !== 'invalid_request' && error.code !== 'invalid_argument')
            )
              throw error;
            // An expected condition failure applies to a fresh write. A lost receipt keeps its original result.
            return { evidence, condition: { checked: true, failure: error } };
          }
          return { evidence, condition: { checked: true, failure: null } };
        },
      },
      (tx, command, { condition }) => body(tx, authoritativeTimeValue(command.time), condition),
      (tx, attempt, { evidence }) => grant.authorize(tx, owner.actor, attempt, evidence, deadline),
    );
  }

  function readBounded<T>(deadline: number, query: (db: CommandTransaction) => Promise<T>) {
    return withBoundedReadConnection(pool, deadline, query, {
      deadlineError: () => new AccessUnavailableError('deadline'),
    });
  }

  async function selected<T>(owner: Owner, deadline: number, query: (db: CommandTransaction) => Promise<T>) {
    await grant.read(owner.actor, deadline);
    const result = await readBounded(deadline, query);
    await grant.read(owner.actor, deadline);
    return result;
  }

  async function storedAreaForResume(owner: Owner, { id, expectedRevision }: Versioned, deadline: number) {
    // Command preparation selects only the actor's exact private row. The write's native gate
    // and revision comparison still precede using the disclosure result.
    const current = await readBounded(deadline, (db) => readGeoSubscription(db, owner, id));
    return current?.revision === expectedRevision && current.state === 'paused' && current.condition.kind === 'area'
      ? current.condition
      : undefined;
  }

  async function currentFor(tx: CommandTransaction, owner: Owner, { id, expectedRevision }: Versioned) {
    const current = await readGeoSubscription(tx, owner, id, true);
    if (!current) throw new ProblemError('not_found');
    if (current.revision !== expectedRevision) throw new ProblemError('conflict');
    return current;
  }

  return {
    async create(actor: Actor, input: Create, requestKey: string, deadline = workStepDeadline()) {
      const owner = ownerOf(actor);
      const condition = structuredClone(normalizeCondition(input.condition));
      const state = input.state === undefined ? 'active' : stateOf(input.state);
      return mutate(
        owner,
        { condition, state },
        'create',
        requestKey,
        deadline,
        async (tx, at, { failure }) => {
          if (failure) throw failure;
          const record = await insertGeoSubscription(tx, owner, { id: newId(owner.route), condition, state, at });
          if (!record) throw new ProblemError('conflict');
          return change(owner.accountId, record);
        },
        () => condition,
      );
    },

    async update(actor: Actor, input: Edit, requestKey: string, deadline = workStepDeadline()) {
      const owner = ownerOf(actor);
      const version = versionFor(owner, input);
      const condition =
        input.condition === undefined ? undefined : structuredClone(normalizeCondition(input.condition));
      const state = input.state === undefined ? undefined : stateOf(input.state);
      const patch = { ...(condition === undefined ? {} : { condition }), ...(state === undefined ? {} : { state }) };
      return mutate(
        owner,
        { ...version, ...patch },
        'update',
        requestKey,
        deadline,
        async (tx, at, prepared) => {
          const current = await currentFor(tx, owner, version);
          const nextState = state ?? current.state;
          const nextCondition = condition ?? current.condition;
          const conditionChanged = !isDeepStrictEqual(current.condition, nextCondition);
          const resumesArea = current.state === 'paused' && nextState === 'active' && nextCondition.kind === 'area';
          if ((conditionChanged || resumesArea) && prepared.failure) throw prepared.failure;
          // The row could have reached this revision after preparation read it.
          if (resumesArea && prepareCondition && !prepared.checked) throw new ProblemError('conflict');
          if (current.state === nextState && !conditionChanged)
            return noEffect({ id: current.id, state: current.state, revision: current.revision });
          if (current.revision === 2147483647) throw new ProblemError('conflict');
          const record = await reviseGeoSubscription(tx, owner, {
            id: version.id,
            condition: nextCondition,
            state: nextState,
            at,
          });
          return change(owner.accountId, record);
        },
        () => condition ?? (state === 'active' ? storedAreaForResume(owner, version, deadline) : undefined),
      );
    },

    async remove(actor: Actor, input: Versioned, requestKey: string, deadline = workStepDeadline()) {
      const owner = ownerOf(actor);
      const version = versionFor(owner, input);
      return mutate(owner, version, 'remove', requestKey, deadline, async (tx) => {
        const current = await currentFor(tx, owner, version);
        await deleteGeoSubscription(tx, owner, current.id);
        return change(owner.accountId, {
          id: current.id,
          state: 'deleted',
          revision: Math.min(current.revision + 1, 2147483647),
        });
      });
    },

    async read(actor: Actor, id: string, deadline = workStepDeadline()): Promise<GeoSubscription | null> {
      const owner = ownerOf(actor);
      if (routeOf(id) !== owner.route) {
        await grant.read(owner.actor, deadline);
        return null;
      }
      return selected(owner, deadline, (db) => readGeoSubscription(db, owner, id));
    },

    async list(actor: Actor, deadline = workStepDeadline()): Promise<GeoSubscription[]> {
      const owner = ownerOf(actor);
      return selected(owner, deadline, (db) => listGeoSubscriptions(db, owner));
    },
  };
}
