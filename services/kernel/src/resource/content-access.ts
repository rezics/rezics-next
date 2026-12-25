import { inheritBookGlobalAuthorizer } from '../access/global-read-preparation.ts';
import { deadlineClient, within } from '../access/authenticate.ts';
import { deriveAccess } from '../access/derived-access.ts';
import { installResourceRoleCatalogue, resourceRoleCatalogue } from '../access/resource-roles.ts';
import { allowRealmRead, realmReadEligibility } from '../community/realm.ts';
import { currentRealmDisclosureScope } from '../content/reads.ts';
import { realmOfItem } from '../content/realm-of-item.ts';
import type { Access, Actor, Resource } from '../request/access.ts';
import { withConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';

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
