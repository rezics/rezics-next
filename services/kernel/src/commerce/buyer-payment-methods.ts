import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { shareAccount } from '../access/account-share.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import {
  authoritativeTimeValue,
  noEffect,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandResult,
  type CommandTransaction,
} from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck, AccessClient, AccountActor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { buyerSnapshot } from './buyer-reads.ts';
import activeMethods from './payment-method-active.sql';
import finishRemoval from './payment-method-finish-remove.sql';
import insertMethod from './payment-method-insert.sql';
import readMethod from './payment-method-read.sql';
import startRemoval from './payment-method-start-remove.sql';
import insertProfile from './payment-profile-insert.sql';
import readProfile from './payment-profile-read.sql';
import recordCustomer from './payment-profile-record-customer.sql';
import startCustomer from './payment-profile-start-customer.sql';
import type {
  PaymentProfileMethodAddress,
  PaymentProfileProviderScope,
  PaymentProfileSetup,
  StripePaymentProfilePort,
} from './payment-profile-provider.ts';
import findSetup from './payment-setup-find.sql';
import finishSetup from './payment-setup-finish.sql';
import insertSetup from './payment-setup-insert.sql';
import pendingSetup from './payment-setup-pending.sql';
import readSetup from './payment-setup-read.sql';
import recordProviderSetup from './payment-setup-record-provider.sql';
import startProviderSetup from './payment-setup-start-provider.sql';

const methodCapacity = 8;
const creationWindowMs = 23 * 60 * 60 * 1000;

export type BuyerPaymentMethodContext = Readonly<{
  actor: AccountActor;
  check: AccessCheck;
  authorization?: CommandAuthorization;
  deadline: number;
  seen: readonly SessionComponent[];
  record?: (component: SessionComponent) => void;
}>;

export type BuyerPaymentMethodsRail = Readonly<{
  providerNamespace: string;
  provider: StripePaymentProfilePort;
}>;

type BuyerKey = { route: number; buyer_account_id: string; provider_namespace: string };
type Profile = { profileRevision: string; firstAttemptAt: string | null; customerId: string | null };
type SetupState = 'pending' | 'succeeded' | 'canceled';
type Setup = {
  id: string;
  profileRevision: string;
  firstAttemptAt: string | null;
  setupIntentId: string | null;
  state: string;
};
type Method = { id: string; paymentMethodId: string | null; state: string };

export type BuyerPaymentSetup = {
  id: string;
  state: SetupState | 'recovery_required';
  clientSecret: string | null;
};
export type BuyerPaymentMethod =
  | {
      id: string;
      state: 'ready';
      brand: string;
      last4: string;
      expiryMonth: number;
      expiryYear: number;
    }
  | { id: string; state: 'removing'; brand: null; last4: null; expiryMonth: null; expiryYear: null };
export type BuyerPaymentMethodList = {
  methods: BuyerPaymentMethod[];
  setup: { id: string; state: 'pending' | 'recovery_required' } | null;
};

function changed<T>(profileRevision: string, value: T): CommandResult<T> {
  return {
    value,
    events: [{ type: 'com.rezics.commerce.payment_profile.updated.v1', subject: profileRevision, data: {} }],
  };
}

function unavailable() {
  return new ProblemError('dependency_unavailable');
}

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw unavailable();
  return value;
}

function changedRow<T>(result: T | T[] | null): T {
  return required(Array.isArray(result) ? result[0] : result);
}

function setupState(row: Setup): SetupState {
  if (row.state === 'pending' || row.state === 'succeeded' || row.state === 'canceled') return row.state;
  throw unavailable();
}

function setupView(row: Setup, clientSecret: string | null = null): BuyerPaymentSetup {
  const state = setupState(row);
  return { id: row.id, state, clientSecret: state === 'pending' ? clientSecret : null };
}

function recoveryRequired(row: Setup): BuyerPaymentSetup {
  if (row.state !== 'pending') return setupView(row);
  return { id: row.id, state: 'recovery_required', clientSecret: null };
}

function ownId(key: BuyerKey, id: string): string {
  if (routeOf(id) !== key.route) throw new ProblemError('not_found');
  return id;
}

export function paymentProfileScope(
  key: BuyerKey,
  profile: Profile,
  firstAttemptAt = required(profile.firstAttemptAt),
): PaymentProfileProviderScope {
  return {
    buyerAccountId: key.buyer_account_id,
    providerNamespace: key.provider_namespace,
    livemode: false,
    profileRevision: profile.profileRevision,
    firstAttemptAt: new Date(firstAttemptAt).toISOString(),
  };
}

function methodAddress(key: BuyerKey, profile: Profile, method: Method): PaymentProfileMethodAddress {
  return {
    ...paymentProfileScope(key, profile),
    customerId: required(profile.customerId),
    paymentMethodId: required(method.paymentMethodId),
  };
}

function setupAddress(key: BuyerKey, profile: Profile, setup: Setup): PaymentProfileSetup {
  if (setup.profileRevision !== profile.profileRevision) throw unavailable();
  return {
    ...paymentProfileScope(key, profile, required(setup.firstAttemptAt)),
    customerId: required(profile.customerId),
    setupAttemptId: setup.id,
    onSessionReuse: true,
  };
}

const removingView = (id: string): BuyerPaymentMethod => ({
  id,
  state: 'removing',
  brand: null,
  last4: null,
  expiryMonth: null,
  expiryYear: null,
});

/** Stripe owns card details. All persistent commands consume exact private buyer-home journal locators. */
export function createBuyerPaymentMethods(options: BuyerPaymentMethodsRail & { pool: Pool; clock: () => Date }) {
  const { pool, provider, clock, providerNamespace } = options;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(providerNamespace)) throw new TypeError('Invalid payment profile provider namespace');

  function keyFor(actor: AccountActor): BuyerKey {
    const route = routeOf(actor.accountId);
    if (route === null) throw new ProblemError('forbidden');
    return { route, buyer_account_id: actor.accountId, provider_namespace: providerNamespace };
  }

  function canRetry(at: string): boolean {
    const elapsed = clock().getTime() - Date.parse(at);
    return elapsed >= 0 && elapsed < creationWindowMs;
  }

  function expired(profile: Profile | null, setup: Setup): boolean {
    if (setup.state !== 'pending' || setup.setupIntentId !== null) return false;
    if (profile?.customerId === null && profile.firstAttemptAt !== null && !canRetry(profile.firstAttemptAt)) return true;
    return setup.firstAttemptAt !== null && !canRetry(setup.firstAttemptAt);
  }

  async function write<T>(
    context: BuyerPaymentMethodContext,
    key: BuyerKey,
    body: (tx: CommandTransaction, at: string) => Promise<CommandResult<T>>,
  ): Promise<T> {
    const authorization = context.authorization;
    if (!authorization) throw new ProblemError('forbidden');
    const result = await runCommand(
      pool,
      {
        ...principalCommandIdentity(context.actor),
        partition: partitionOf(key.route),
        deadline: context.deadline,
        authorization,
        clock,
      },
      async (tx, { time }) => {
        await shareAccount(tx, key.buyer_account_id);
        return body(tx, authoritativeTimeValue(time));
      },
    );
    if (result.position > 0n)
      context.record?.({ partition: result.partition, epoch: result.epoch, position: result.position });
    return result.value;
  }

  async function read<T>(
    context: BuyerPaymentMethodContext,
    denied: 'forbidden' | 'not_found',
    run: (client: AccessClient) => Promise<T>,
  ): Promise<T> {
    return (await buyerSnapshot({ ...context, pool }, denied, undefined, run)).value;
  }

  async function callProvider<T>(context: BuyerPaymentMethodContext, call: () => Promise<T>): Promise<T> {
    requireAccessDeadline(context.deadline);
    try {
      return await call();
    } catch {
      // Upstream errors can include provider response bodies and short-lived client capabilities.
      throw unavailable();
    }
  }

  async function listSnapshot(context: BuyerPaymentMethodContext, key: BuyerKey) {
    return read(context, 'forbidden', async (client) => ({
      profile: await readProfile.run(client, key),
      setup: await pendingSetup.run(client, key),
      methods: await activeMethods.run(client, key),
    }));
  }

  async function list(context: BuyerPaymentMethodContext): Promise<BuyerPaymentMethodList> {
    const key = keyFor(context.actor);
    const initial = await listSnapshot(context, key);
    const profile = initial.profile;
    if (!profile) return { methods: [], setup: null };
    const views = new Map(
      await Promise.all(
        initial.methods.map(async (method): Promise<[string, BuyerPaymentMethod]> => {
          if (method.state === 'removing') return [method.id, removingView(method.id)];
          const observation = await callProvider(context, () =>
            provider.observePaymentProfileMethod(methodAddress(key, profile, method)),
          );
          if (observation.status !== 'attached') return [method.id, removingView(method.id)];
          return [
            method.id,
            {
              id: method.id,
              state: 'ready',
              brand: observation.brand,
              last4: observation.last4,
              expiryMonth: observation.expMonth,
              expiryYear: observation.expYear,
            },
          ];
        }),
      ),
    );
    const current = await listSnapshot(context, key);
    const methods = current.methods.flatMap((method) => {
      if (method.state === 'removing') return [removingView(method.id)];
      const view = views.get(method.id);
      return view && current.profile?.profileRevision === profile.profileRevision ? [view] : [];
    });
    return {
      methods,
      setup: current.setup
        ? { id: current.setup.id, state: expired(current.profile, current.setup) ? 'recovery_required' : 'pending' }
        : null,
    };
  }

  async function currentSetup(context: BuyerPaymentMethodContext, key: BuyerKey, setupId: string) {
    return read(context, 'not_found', async (client) => {
      const setup = await readSetup.run(client, { ...key, setup_id: setupId });
      if (!setup) throw new ProblemError('not_found');
      return { setup, profile: required(await readProfile.run(client, key)) };
    });
  }

  async function adoptCustomer(context: BuyerPaymentMethodContext, key: BuyerKey, profile: Profile, customerId: string) {
    return write(context, key, async (tx) => {
      const current = required(await readProfile.run(tx, key));
      if (current.profileRevision !== profile.profileRevision) throw unavailable();
      if (current.customerId === customerId) return noEffect(current);
      if (current.customerId !== null) throw unavailable();
      const updated = await recordCustomer.run(tx, {
        ...key,
        profile_revision: current.profileRevision,
        customer_id: customerId,
      });
      return changed(current.profileRevision, changedRow<Profile>(updated));
    });
  }

  async function finishObservedSetup(
    context: BuyerPaymentMethodContext,
    key: BuyerKey,
    setup: Setup,
    profile: Profile,
    observation: Awaited<ReturnType<StripePaymentProfilePort['observePaymentProfileSetup']>>,
    includeSecret: boolean,
  ): Promise<BuyerPaymentSetup> {
    if (observation.status === 'pending') {
      const current = await currentSetup(context, key, setup.id);
      return setupView(current.setup, includeSecret ? observation.clientSecret : null);
    }
    if (observation.status === 'succeeded') {
      const paymentMethodId = observation.paymentMethodId;
      const method = await callProvider(context, () =>
        provider.observePaymentProfileMethod({
          ...paymentProfileScope(key, profile),
          customerId: required(profile.customerId),
          paymentMethodId,
        }),
      );
      if (method.status !== 'attached') {
        // A concurrent confirmation may have been followed by removal while this observation was in flight.
        const current = await currentSetup(context, key, setup.id);
        if (current.setup.state !== 'pending') return setupView(current.setup);
        throw unavailable();
      }
    }
    const result = await write(context, key, async (tx) => {
      const current = await readSetup.run(tx, { ...key, setup_id: setup.id });
      if (!current) throw new ProblemError('not_found');
      if (current.state !== 'pending') return noEffect(current);
      if (current.setupIntentId !== observation.setupIntentId || current.profileRevision !== profile.profileRevision)
        throw unavailable();
      if (observation.status === 'succeeded') {
        changedRow(
          await insertMethod.run(tx, {
            ...key,
            profile_revision: current.profileRevision,
            method_id: newId(key.route),
            setup_id: current.id,
            payment_method_id: observation.paymentMethodId,
          }),
        );
      }
      const finished = await finishSetup.run(tx, {
        ...key,
        setup_id: current.id,
        setup_intent_id: observation.setupIntentId,
        state: observation.status,
      });
      return changed(current.profileRevision, changedRow<Setup>(finished));
    });
    return setupView(result);
  }

  async function advance(
    context: BuyerPaymentMethodContext,
    key: BuyerKey,
    setupId: string,
    includeSecret: boolean,
  ): Promise<BuyerPaymentSetup> {
    let { setup, profile }: { setup: Setup; profile: Profile } = await currentSetup(context, key, setupId);
    if (setup.state !== 'pending') return setupView(setup);
    if (!includeSecret && setup.setupIntentId === null)
      return expired(profile, setup) ? recoveryRequired(setup) : setupView(setup);

    if (profile.firstAttemptAt === null) {
      profile = await write(context, key, async (tx, at) => {
        const current = required(await readProfile.run(tx, key));
        if (current.firstAttemptAt !== null) return noEffect(current);
        const started = await startCustomer.run(tx, {
          ...key,
          profile_revision: current.profileRevision,
          first_attempt_at: at,
        });
        return changed(current.profileRevision, changedRow<Profile>(started));
      });
    }
    if (profile.customerId === null) {
      const scope = paymentProfileScope(key, profile);
      const discovered = await callProvider(context, () =>
        canRetry(scope.firstAttemptAt)
          ? provider.createPaymentProfileCustomer(scope)
          : provider.findPaymentProfileCustomer(scope),
      );
      if (!discovered) return recoveryRequired((await currentSetup(context, key, setup.id)).setup);
      profile = await adoptCustomer(context, key, profile, discovered.customerId);
    }

    if (setup.firstAttemptAt === null) {
      setup = await write(context, key, async (tx, at) => {
        const current = await readSetup.run(tx, { ...key, setup_id: setupId });
        if (!current) throw new ProblemError('not_found');
        if (current.state !== 'pending' || current.firstAttemptAt !== null) return noEffect(current);
        const started = await startProviderSetup.run(tx, { ...key, setup_id: setupId, first_attempt_at: at });
        return changed(current.profileRevision, changedRow<Setup>(started));
      });
    }
    if (setup.state !== 'pending') return setupView(setup);

    const address = setupAddress(key, profile, setup);
    if (setup.setupIntentId === null) {
      if (!canRetry(address.firstAttemptAt))
        return recoveryRequired((await currentSetup(context, key, setup.id)).setup);
      const created = await callProvider(context, () => provider.createPaymentProfileSetup(address));
      setup = await write(context, key, async (tx) => {
        const current = await readSetup.run(tx, { ...key, setup_id: setupId });
        if (!current) throw new ProblemError('not_found');
        if (current.state !== 'pending' || current.setupIntentId === created.setupIntentId) return noEffect(current);
        if (current.setupIntentId !== null) throw unavailable();
        const recorded = await recordProviderSetup.run(tx, {
          ...key,
          setup_id: setupId,
          setup_intent_id: created.setupIntentId,
        });
        return changed(current.profileRevision, changedRow<Setup>(recorded));
      });
    }
    if (setup.state !== 'pending') return setupView(setup);
    const setupIntentId = required(setup.setupIntentId);
    const observed = await callProvider(context, () => provider.observePaymentProfileSetup({ ...address, setupIntentId }));
    return finishObservedSetup(context, key, setup, profile, observed, includeSecret);
  }

  async function begin(context: BuyerPaymentMethodContext, input: { requestKey: string; onSessionReuse: true }) {
    if (input.onSessionReuse !== true || input.requestKey.length < 1 || input.requestKey.length > 255)
      throw new ProblemError('invalid_request');
    const key = keyFor(context.actor);
    const digest = createHash('sha256').update(input.requestKey).digest('hex');
    const id = await write(context, key, async (tx, at) => {
      const prior = await findSetup.run(tx, { ...key, request_key_hash: digest });
      if (prior) return noEffect(prior.id);
      if (await pendingSetup.run(tx, key))
        throw new ProblemError('conflict', { detail: 'Resume the pending payment setup first.' });
      if ((await activeMethods.run(tx, key)).length >= methodCapacity)
        throw new ProblemError('conflict', { detail: 'Remove a saved method before adding another.' });
      const profile =
        (await readProfile.run(tx, key)) ??
        changedRow<Profile>(await insertProfile.run(tx, { ...key, profile_revision: newId(key.route) }));
      const setup = changedRow<Setup>(
        await insertSetup.run(tx, {
          ...key,
          profile_revision: profile.profileRevision,
          setup_id: newId(key.route),
          request_key_hash: digest,
          consented_at: at,
        }),
      );
      return changed(profile.profileRevision, setup.id);
    });
    return advance(context, key, id, true);
  }

  function resume(context: BuyerPaymentMethodContext, setupId: string) {
    const key = keyFor(context.actor);
    return advance(context, key, ownId(key, setupId), true);
  }

  function confirm(context: BuyerPaymentMethodContext, setupId: string) {
    const key = keyFor(context.actor);
    return advance(context, key, ownId(key, setupId), false);
  }

  async function remove(context: BuyerPaymentMethodContext, methodId: string): Promise<{ id: string; state: 'removed' }> {
    const key = keyFor(context.actor);
    const locator = { ...key, method_id: ownId(key, methodId) };
    const admission = await write<{ profile: Profile; method: Method } | null>(context, key, async (tx) => {
      const method = await readMethod.run(tx, locator);
      if (!method) throw new ProblemError('not_found');
      if (method.state === 'removed') return noEffect(null);
      const profile = required(await readProfile.run(tx, key));
      if (method.state === 'removing') return noEffect({ profile, method });
      const removing = changedRow<Method>(await startRemoval.run(tx, locator));
      return changed(profile.profileRevision, { profile, method: removing });
    });
    if (admission) {
      const { profile, method } = admission;
      const address = methodAddress(key, profile, method);
      await callProvider(context, () => provider.detachPaymentProfileMethod({ ...address, removeAttemptId: methodId }));
      await write(context, key, async (tx) => {
        const current = await readMethod.run(tx, locator);
        if (!current) throw new ProblemError('not_found');
        if (current.state === 'removed') return noEffect(null);
        changedRow(await finishRemoval.run(tx, { ...locator, payment_method_id: address.paymentMethodId }));
        return changed(profile.profileRevision, null);
      });
    }
    return { id: methodId, state: 'removed' };
  }

  return { list, begin, resume, confirm, remove };
}
