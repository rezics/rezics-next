import { accountDeletionRuntime, registerAccountDeletionRuntime } from '../../support/account-deletion.ts';
import { WEBSITE_CLIENT_ID } from '@rezics/auth';
import { allowedWebsiteScope } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import type { Access, AccountActor, ActionCatalogue } from '../../../src/request/access.ts';
import type { Kernel } from '../../../src/http/kernel.ts';
import type { KeyRing } from '../../../src/tokens/seal.ts';
import { createNativeContentSystemWithOrdinaryScopes, nativeWebsiteCredentials } from './native-system.ts';

export type ContentAccountState = 'active' | 'suspended';

/** A credential and identity observed by the production Access verifier. */
export interface ContentCredential {
  readonly bearer: string;
  readonly actor: AccountActor;
}

export interface ContentActors {
  readonly anonymous: null;
  readonly author: ContentCredential;
  readonly other: ContentCredential;
  readonly moderator: ContentCredential;
  readonly suspended: ContentCredential;
  readonly worker: ContentCredential;
  readonly otherWorker: ContentCredential;
}

export interface ContentAuthClient {
  readonly id: string;
  readonly kind: 'first-party' | 'confidential';
}

export interface ContentSystemOptions {
  /** Migrated source database used as the template for an isolated fixture database. */
  readonly databaseUrl: string;
  /** Optional isolated database namespace for deterministic fixture assertions. */
  readonly namespace?: string;
  /** Exercise historical reaction kinds through their native writer. */
  readonly includeRetainedReactionSets?: true;
  /** Supply a separately instrumented Auth database pool before the production handler is constructed. */
  readonly authPoolFactory?: (databaseUrl: string) => Promise<{
    readonly pool: Pool;
    close(): Promise<void>;
  }>;
}

export interface ContentSystem {
  readonly database: {
    /** Isolated migrated application database used by Kernel and Access. */
    readonly pool: Pool;
    /** Administrative connection used only for fixture namespace lifecycle/setup. */
    readonly admin: Pool;
    /** Isolated migrated Auth database. */
    readonly authPool: Pool;
    /** Administrative connection for Auth database lifecycle/setup. */
    readonly authAdmin: Pool;
  };
  readonly kernel: Kernel;
  readonly routeKey: Uint8Array;
  readonly tokenKeys: KeyRing;
  readonly actors: ContentActors;
  readonly auth: {
    readonly ordinaryClient: ContentAuthClient;
    readonly ordinaryScopes: readonly string[];
    readonly websiteClient: ContentAuthClient;
    /** Obtain a real Auth-issued token for a provisioned account and registered client. */
    issue(input: {
      readonly accountId: string;
      readonly clientId: string;
      readonly scopes: readonly string[];
      readonly requestedBy?: string;
    }): Promise<ContentCredential>;
    /** Refresh through the real Auth service while retaining the registered client identity. */
    refresh(input: { readonly refreshToken: string }): Promise<ContentCredential>;
  };
  readonly access: Access;
  /** Construct a fresh production verifier/cache for a cold native read sample. */
  readonly createFreshAccess: (observeJwks?: (request: Request, response: Response) => Promise<void>) => Access;
  /** Mount the same native routes, rate stage and fixture policy on a captured application pool. */
  readonly createKernelForPool: (pool: Pool, access?: Access) => Kernel;
  /** Catalogue derived from the routes mounted on this real Kernel. */
  readonly actions: ActionCatalogue;
  readonly clock: {
    setCommandTime(instant: string): Promise<void>;
    setCursorVerificationTime(instant: string): Promise<void>;
  };
  readonly transport: {
    /** Route an exact Request through Kernel.handle and retain both wire objects. */
    capture(request: Request): Promise<{ readonly request: Request; readonly response: Response }>;
  };
  close(): Promise<void>;
}

const governanceCredentialPorts = new WeakMap<ContentSystem, () => Promise<ContentCredential>>();

/** Issue the fixture's real Auth credential for product-level governance setup. */
export async function contentGovernanceCredential(system: ContentSystem): Promise<ContentCredential> {
  const port = governanceCredentialPorts.get(system);
  if (!port) throw new TypeError('Content system was not created by createContentSystem');
  return port();
}

/** Complete the native fixture with ordinary actors using its existing confidential Website client. */
export async function createContentSystem(options: ContentSystemOptions): Promise<ContentSystem> {
  return createContentSystemWithOrdinaryScopes(options);
}

/** Select ordinary product scopes without changing the shared fixture's frozen options contract. */
export async function createContentSystemWithOrdinaryScopes(
  options: ContentSystemOptions,
  ordinaryScopes?: readonly string[],
): Promise<ContentSystem> {
  const native = await createNativeContentSystemWithOrdinaryScopes(options, ordinaryScopes);
  try {
    const websiteClient = { id: WEBSITE_CLIENT_ID, kind: 'confidential' as const };
    const { issue: issueWebsite, refresh: refreshWebsite } = nativeWebsiteCredentials(native);
    const issue: ContentSystem['auth']['issue'] = async (input) => {
      if (input.clientId === websiteClient.id)
        return issueWebsite({
          accountId: input.accountId,
          scopes: input.scopes,
          ...(input.requestedBy === undefined ? {} : { requestedBy: input.requestedBy }),
        });
      return native.auth.issue(input);
    };

    const refresh: ContentSystem['auth']['refresh'] = async ({ refreshToken }) => {
      // The native first-party helper accepts its real session cookie, while
      // the confidential website client accepts its opaque rotating token.
      if (refreshToken.includes('=')) return native.auth.refresh({ refreshToken });
      return refreshWebsite(refreshToken);
    };

    const websiteActions = [...native.actions.keys()].filter(allowedWebsiteScope);
    const worker = await issueWebsite({
      accountId: native.actors.author.actor.accountId,
      scopes: websiteActions,
    });
    const otherWorker = await issueWebsite({
      accountId: native.actors.other.actor.accountId,
      scopes: websiteActions,
    });

    const system: ContentSystem = {
      database: native.database,
      kernel: native.kernel,
      routeKey: native.routeKey,
      tokenKeys: native.tokenKeys,
      actors: { ...native.actors, worker, otherWorker },
      auth: {
        ordinaryClient: native.auth.ordinaryClient,
        ordinaryScopes: native.auth.ordinaryScopes,
        websiteClient,
        issue,
        refresh,
      },
      access: native.access,
      createFreshAccess: native.createFreshAccess,
      createKernelForPool: native.createKernelForPool,
      actions: native.actions,
      clock: native.clock,
      transport: native.transport,
      close: native.close,
    };
    let governanceCredential: Promise<ContentCredential> | undefined;
    const governance = () =>
      (governanceCredential ??= native.database.pool
        .query<{ accountId: string }>('SELECT account_id::text AS "accountId" FROM access.governance_bootstrap')
        .then((result) => {
          const accountId = result.rows[0]?.accountId;
          if (!accountId) throw new Error('Content fixture governance account is missing');
          return native.auth.issue({
            accountId,
            clientId: native.auth.ordinaryClient.id,
            scopes: native.actors.author.actor.scopes,
          });
        }));
    governanceCredentialPorts.set(system, governance);
    registerAccountDeletionRuntime(system, accountDeletionRuntime(native));
    return system;
  } catch (error) {
    try {
      await native.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Content fixture construction and cleanup failed');
    }
    throw error;
  }
}
