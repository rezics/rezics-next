import { createContentEditionBuyerFactReader } from '../commerce/content-edition-buyer-fact.ts';
import { createContentPostBuyerFactReader } from '../commerce/content-post-buyer-fact.ts';
import { createAccess } from '../access/factory.ts';
import { createRealmMembership } from '../community/membership.ts';
import { bindNativeRealmRoleReader } from '../community/native-realm-role-reader.ts';
import type { Access, AccessConfig, AccessFactory, AccessRealmRoleReader } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Pool } from 'pg';

export class KernelAccessCompositionError extends Error {
  constructor() {
    super('Access was resolved before kernel composition finished');
    this.name = 'KernelAccessCompositionError';
  }
}

/** One Access per kernel, built on first use after composition from the complete
 * mounted catalogue; composition code receives Access lazily. Standalone test
 * compositions may supply their already-complete catalogue in resolveAccess.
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
  const factory = options.access ?? createAccess;
  const contentEditionBuyerFactReader = createContentEditionBuyerFactReader({
    pool: options.pool,
    clock: options.clock,
  });
  const contentPostBuyerFactReader = createContentPostBuyerFactReader({
    pool: options.pool,
    clock: options.clock,
  });
  let access: Access | undefined;
  let realmMembership: ReturnType<typeof createRealmMembership> | undefined;
  function membershipReader() {
    if (!realmMembership) {
      if (!access) throw new Error('Realm membership role reader is not installed');
      realmMembership = createRealmMembership({
        pool: options.pool,
        access,
        referenceKeys: options.tokens,
        clock: options.clock,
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
    bindNativeRealmRoleReader(realmRoleReader, options.pool);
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
      clock: options.clock,
      contentEditionBuyerFactReader,
      contentPostBuyerFactReader,
    }));
  };
  return { resolveAccess, realmRoleReader, installedAccess: () => access };
}
