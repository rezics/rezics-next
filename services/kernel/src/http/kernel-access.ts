import { inheritBookGlobalAuthorizer } from '../access/global-read-preparation.ts';
import { createContentEditionBuyerFactReader } from '../commerce/content-edition-buyer-fact.ts';
import { createContentPostBuyerFactReader } from '../commerce/content-post-buyer-fact.ts';
import { deadlineClient, within } from '../access/authenticate.ts';
import { createAccess } from '../access/factory.ts';
import { deriveAccess } from '../access/derived-access.ts';
import { installResourceRoleCatalogue, resourceRoleCatalogue } from '../access/resource-roles.ts';
import { allowRealmRead } from '../community/realm-read.ts';
import { createRealmMembership } from '../community/membership.ts';
import { realmReadEligibility } from '../community/access-capabilities.ts';
import { currentRealmDisclosureScope } from '../content/reads.ts';
import { realmOfItem } from '../content/realm-of-item.ts';
import type { Access, AccessConfig, AccessFactory, AccessRealmRoleReader, Actor, Resource } from '../request/access.ts';
import { withConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Pool } from 'pg';

type ContentReadAssociation = Readonly<{ realmId: string | null }>;
type ContentReadProof = Readonly<{
  actor: Actor;
  action: string;
  resource: Resource;
  primary: unknown;
  association: ContentReadAssociation;
  realmResource?: Resource;
  realmEvidence?: unknown;
  valid: boolean;
}>;
const realmAwareAccesses = new WeakMap<Access, Access>();
const realmAwareWraps = new WeakSet<Access>();

/** A Realm's read grant gates every content item on its boards. Bind the
 * relationship before checkout, then recheck it with both read formulas at T.
 * Wrapping is identity-preserving: parent Content and worker authorization share
 * one wrap of the mounted Access.
 */
export function realmAwareContentAccess(access: Access): Access {
  if (realmAwareWraps.has(access)) return access;
  const existing = realmAwareAccesses.get(access);
  if (existing) return existing;
  const proofs = new WeakMap<object, ContentReadProof>();
  const wrapped = deriveAccess(access, {
    async prepare(actor, action, resource, context) {
      const primary = access.prepare ? await access.prepare(actor, action, resource, context) : undefined;
      if (action !== 'thread:read' && action !== 'post:read') return primary;

      const scope = currentRealmDisclosureScope();
      const kind = action === 'thread:read' ? 'thread' : 'post';
      const realmId =
        scope?.realmId !== undefined
          ? scope.realmId
          : await withConnection(context.pool, (connection) =>
              within(context.deadline, () =>
                realmOfItem(deadlineClient(connection, context.deadline), kind, resource.route, resource.id),
              ),
            );
      if (scope && scope.realmId === undefined && realmId !== undefined) scope.realmId = realmId;
      const association: ContentReadAssociation = { realmId: realmId ?? null };
      let realmResource: Resource | undefined;
      let realmEvidence: unknown;
      let valid = realmId !== undefined;
      if (association.realmId !== null) {
        const realmRoute = routeOf(association.realmId);
        valid = realmRoute !== null;
        if (realmRoute !== null) {
          if (
            scope?.realmResource?.route === realmRoute &&
            scope.realmResource.id === association.realmId &&
            scope.realmEvidencePrepared
          ) {
            realmResource = scope.realmResource;
            realmEvidence = scope.realmEvidence;
          } else {
            const preparedResource: Resource = {
              route: realmRoute,
              id: association.realmId,
              eligibility: realmReadEligibility({
                route: realmRoute,
                id: association.realmId,
              }),
            };
            realmResource = preparedResource;
            realmEvidence = access.prepare
              ? await access.prepare(actor, 'realm:read', preparedResource, context)
              : undefined;
            if (scope) {
              scope.realmResource = preparedResource;
              scope.realmEvidence = realmEvidence;
              scope.realmEvidencePrepared = true;
            }
          }
        }
      }
      // Keep native permission evidence recognizable to durable restoration and
      // deadline readers. The side table adds Realm checks without replacing it.
      const proof = typeof primary === 'object' && primary !== null ? primary : Object.freeze({});
      proofs.set(proof, {
        actor,
        action,
        resource,
        primary,
        association,
        ...(realmResource ? { realmResource } : {}),
        ...(realmEvidence === undefined ? {} : { realmEvidence }),
        valid,
      });
      return proof;
    },
    async authorize(client, actor, action, resource, evidence, time) {
      const proof = typeof evidence === 'object' && evidence !== null ? proofs.get(evidence) : undefined;
      if (!proof) return access.authorize(client, actor, action, resource, evidence, time);
      if (
        proof.actor !== actor ||
        proof.action !== action ||
        proof.resource.route !== resource.route ||
        proof.resource.id !== resource.id ||
        !proof.valid
      )
        return false;
      const primaryAllowed = await access.authorize(client, actor, action, resource, proof.primary, time);
      if (!primaryAllowed) return false;

      const kind = action === 'thread:read' ? 'thread' : 'post';
      const scope = currentRealmDisclosureScope();
      if (scope?.realmId !== undefined && scope.realmId !== proof.association.realmId) return false;
      if (scope?.associationCheck) {
        if (!(await scope.associationCheck)) return false;
      } else {
        const associationCheck = realmOfItem(client, kind, resource.route, resource.id).then(
          (realmId) => realmId === proof.association.realmId,
        );
        if (scope) scope.associationCheck = associationCheck;
        if (!(await associationCheck)) return false;
      }
      if (proof.association.realmId === null) return true;
      const { realmResource } = proof;
      if (!realmResource) return false;
      if (scope?.accessCheck) return scope.accessCheck;
      // A withdrawn parent denies the candidate. The caller owns item concealment or list omission.
      const accessCheck = allowRealmRead(
        (db, at) => access.authorize(db, actor, 'realm:read', realmResource, proof.realmEvidence, at),
        client,
        time,
      );
      if (scope) scope.accessCheck = accessCheck;
      return accessCheck;
    },
  });
  // The recognized Book action delegates to the native authorizer. Realm
  // association proofs are minted only for thread and post reads.
  inheritBookGlobalAuthorizer(access.authorize, wrapped.authorize);
  const catalogue = resourceRoleCatalogue(access);
  if (catalogue) installResourceRoleCatalogue(wrapped, catalogue);
  realmAwareAccesses.set(access, wrapped);
  realmAwareWraps.add(wrapped);
  return wrapped;
}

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
  return { resolveAccess, realmRoleReader };
}
