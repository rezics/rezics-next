import { MAX_CONSENTED_SCOPES } from '@rezics/auth-contract';
import { createContentEditionBuyerFactReader } from '../commerce/content-edition-buyer-fact.ts';
import { createContentPostBuyerFactReader } from '../commerce/content-post-buyer-fact.ts';
import { contentPurchaseAccess } from '../access/adapters/content-purchases.ts';
import { defaultKernelActions, effectiveAccessActions } from '../access/action-declarations.ts';
import { createAccess } from '../access/factory.ts';
import { assertDeclaredResourceTypes, type ResourceRoleCatalogue } from '../access/resource-roles.ts';
import { assertReceiptKeyRing, configureReceiptKeys } from '../command/receipt-key.ts';
import { memoizedValue } from '../memoized.ts';
import { configureDefinitionCatalogue } from '../semantic/definition-catalogue.ts';
import { createRealmMembership } from '../community/membership.ts';
import { bindNativeRealmRoleReader } from '../community/native-realm-role-reader.ts';
import type { Access, AccessConfig, AccessFactory, AccessRealmRoleReader } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Pool } from 'pg';

/** Validate before exposing a resolver, even if this host will construct Access lazily. */
export function verifyKernelActions(actions: AccessConfig['actions'], resourceRoles?: ResourceRoleCatalogue) {
  const count = effectiveAccessActions(actions).size;
  if (count > MAX_CONSENTED_SCOPES)
    throw new Error(`Kernel action catalogue has ${count} actions; consented scope bound is ${MAX_CONSENTED_SCOPES}`);
  assertDeclaredResourceTypes(actions, resourceRoles);
}

export function bindKernelKeys(pool: Pool, tokens: KeyRing, receiptKeys: KeyRing) {
  assertReceiptKeyRing(receiptKeys, tokens);
  configureReceiptKeys(pool, receiptKeys);
  configureDefinitionCatalogue(pool, tokens);
}

export function kernelClock(source: () => Date) {
  return () => {
    const instant = source();
    if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) throw new TypeError('Invalid command clock');
    return instant;
  };
}

/** Only default declarations cross native hosts. No pool, actor, evidence or clock is shared. */
function verifiedDefaultActions() {
  return memoizedValue(verifiedDefaultActions, () => {
    const actions = defaultKernelActions();
    verifyKernelActions(actions);
    return actions;
  });
}

export function createNativeKernelAccess(input: {
  pool: Pool;
  tokens: KeyRing;
  receiptKeys: KeyRing;
  clock: () => Date;
  deadlineNow: () => number;
  access: AccessFactory;
}): Access {
  const actions = verifiedDefaultActions();
  bindKernelKeys(input.pool, input.tokens, input.receiptKeys);
  const { resolveAccess } = createKernelAccessResolver({
    pool: input.pool,
    tokens: input.tokens,
    clock: kernelClock(input.clock),
    deadlineNow: input.deadlineNow,
    access: input.access,
  });
  return resolveAccess({ actions });
}

export class KernelAccessCompositionError extends Error {
  constructor() {
    super('Access was resolved before kernel composition finished');
    this.name = 'KernelAccessCompositionError';
  }
}

/** Resolve one Access per host. HTTP supplies its final catalogue after all mounts.
 * Native hosts pass their complete declarations directly to resolveAccess.
 */
export function createKernelAccessResolver(options: {
  pool: Pool;
  tokens: KeyRing;
  clock: () => Date;
  /** Real wall time for the Realm membership role reader's request deadlines. */
  deadlineNow: () => number;
  access?: Access | AccessFactory;
  realmRoleReader?: AccessRealmRoleReader;
  /** Undefined until the kernel has mounted its last route. */
  composedActions?: () => AccessConfig['actions'] | undefined;
}): {
  resolveAccess: (config: AccessConfig) => Access;
  installedAccess: () => Access | undefined;
  realmRoleReader: AccessRealmRoleReader;
} {
  const { pool, clock } = options;
  const selected = options.access ?? createAccess;
  const factory =
    typeof selected === 'function'
      ? contentPurchaseAccess(selected, pool, createContentPostBuyerFactReader, createContentEditionBuyerFactReader)
      : selected;
  let access: Access | undefined;
  let realmMembership: ReturnType<typeof createRealmMembership> | undefined;
  function membershipReader() {
    if (!realmMembership) {
      if (!access) throw new Error('Realm membership role reader is not installed');
      realmMembership = createRealmMembership({
        pool,
        access,
        referenceKeys: options.tokens,
        clock,
        deadlineNow: options.deadlineNow,
      });
    }
    return realmMembership.roleReader;
  }
  const realmRoleReader: AccessRealmRoleReader =
    options.realmRoleReader ??
    Object.assign(
      (client: Parameters<AccessRealmRoleReader>[0], input: Parameters<AccessRealmRoleReader>[1]) =>
        membershipReader()(client, input),
      {
        batch: ((client, input) => membershipReader().batch!(client, input)) as NonNullable<
          AccessRealmRoleReader['batch']
        >,
      },
    );
  if (options.realmRoleReader === undefined) {
    bindNativeRealmRoleReader(realmRoleReader, pool);
    // Forward the native invocation receipts with the reader. A callable proxy
    // alone loses the owner's work declaration and makes metered authority
    // unavailable even when the current membership itself is readable.
    Object.defineProperties(realmRoleReader, {
      work: { get: () => membershipReader().work },
      batchWork: { get: () => membershipReader().batchWork },
    });
  }
  const resolveAccess = (config: AccessConfig): Access => {
    if (typeof factory !== 'function') return (access = factory);
    if (access) return access;
    const actions = options.composedActions ? options.composedActions() : config.actions;
    if (!actions) throw new KernelAccessCompositionError();
    return (access = factory({
      ...config,
      actions,
      realmRoleReader,
      clock,
    }));
  };
  return { resolveAccess, realmRoleReader, installedAccess: () => access };
}
