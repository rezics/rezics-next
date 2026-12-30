import {
  compilePolicyCatalogue,
  decidePolicy,
  type PolicyCatalogue,
  type PolicyDecision,
  type PolicyFacts,
  type PolicyMode,
  type PolicySubjectFacts,
} from '@rezics/access';
import type { Access, ActionCatalogue } from '../request/access.ts';
import { isGlobalReachAction } from './governance-reach.ts';
import { memoizedValue } from '../memoized.ts';
import { isDefaultAccessActions } from './action-declarations.ts';
import {
  resolveResourceRoles,
  resourceRoleCatalogue,
  type ResourceRoleCatalogue,
  type ResolvedResourceRoles,
} from './resource-roles.ts';
import type { NativePermissionProjection } from './permission-projection.ts';
export type { NativePermissionProjection } from './permission-projection.ts';

const nativePolicyCatalogues = new WeakMap<ResolvedResourceRoles, PolicyCatalogue>();
const completeDeclaredTypes = new WeakMap<PolicyCatalogue, ReadonlyMap<string, readonly string[]>>();

function subject(
  row: NativePermissionProjection,
  prefix:
    | 'actor'
    | 'principal'
    | 'explicitActor'
    | 'explicitPrincipal'
    | 'globalActor'
    | 'globalPrincipal'
    | 'explicitGlobalActor'
    | 'explicitGlobalPrincipal',
): PolicySubjectFacts {
  const key = (name: string) => `${prefix}${name}` as keyof NativePermissionProjection;
  return {
    actionGrant: row[key('ActionGrant')] ?? null,
    resourceRoleGrant: row[key('ResourceRoleGrant')] ?? null,
    ownAccount: row[key('OwnAccountGrant')] ?? null,
    authenticatedBenefit: row[key('AuthenticatedBenefitGrant')] ?? null,
  };
}

/** Project the one native Access registration into the standalone data catalogue. */
export function compileNativePolicyCatalogue(actions: ActionCatalogue, roles: ResolvedResourceRoles): PolicyCatalogue {
  const typesByAction = new Map<string, Set<string>>();
  for (const [type, template] of roles.types) {
    const registeredRoles = [template.owner, ...template.standing].filter((role): role is string => role !== undefined);
    for (const role of registeredRoles) {
      for (const action of roles.roles.get(role) ?? []) {
        const types = typesByAction.get(action) ?? new Set<string>();
        types.add(type);
        typesByAction.set(action, types);
      }
    }
  }
  const hasOwnAccountAction = [...actions.values()].some((metadata) => metadata.authority === 'own-account');
  const knownTypes = new Set([...roles.types.keys(), ...(hasOwnAccountAction ? (['access.account'] as const) : [])]);
  const completeTypes = new Map<string, readonly string[]>();
  const result = compilePolicyCatalogue({
    actions: [...actions].map(([action, metadata]) => {
      const declared = [
        ...new Set([
          ...(metadata['x-resource-types'] ?? []),
          ...(typesByAction.get(action) ?? []),
          ...(metadata.authority === 'own-account' ? ['access.account'] : []),
        ]),
      ];
      completeTypes.set(action, declared);
      return {
        action,
        anonymous: metadata.anonymous,
        authority: metadata.authority === 'own-account' ? 'own-account' : 'resource',
        resourceTypes: declared.filter((type) => knownTypes.has(type)),
        globalReach: isGlobalReachAction(action),
      };
    }),
    roles: [...roles.roles].map(([role, values]) => ({ role, actions: [...values] })),
    resourceTypes: [
      ...[...roles.types].map(([type, template]) => ({
        type,
        ...(template.owner ? { ownerRole: template.owner } : {}),
        standingRoles: [...template.standing],
      })),
      ...(roles.types.has('access.account') || !hasOwnAccountAction
        ? []
        : [{ type: 'access.account', standingRoles: [] }]),
    ],
  });
  if (!result.ok)
    throw new TypeError(
      `Invalid native Access policy catalogue: ${result.errors.map((error) => error.code).join(',')}`,
    );
  nativePolicyCatalogues.set(roles, result.catalogue);
  completeDeclaredTypes.set(result.catalogue, completeTypes);
  return result.catalogue;
}

/** Resolve static declarations once. Mutable grant indexes and every current decision remain host-local. */
export function nativePermissionDeclarations(input: ActionCatalogue, extension?: ResourceRoleCatalogue) {
  function compile(actions: ActionCatalogue) {
    const catalogue = resolveResourceRoles(actions, extension);
    return { actions, catalogue, policyCatalogue: compileNativePolicyCatalogue(actions, catalogue) };
  }
  if (extension || !isDefaultAccessActions(input)) {
    // A caller may mutate a custom catalogue after the Access factory returns.
    return compile(new Map([...input].map(([action, metadata]) => [action, { ...metadata }])));
  }
  const prepared = memoizedValue(nativePermissionDeclarations, () => compile(input));
  const catalogue: ResolvedResourceRoles = {
    roles: new Map(prepared.catalogue.roles),
    types: new Map(prepared.catalogue.types),
    declaredTypes: new Map(prepared.catalogue.declaredTypes ?? []),
  };
  nativePolicyCatalogues.set(catalogue, prepared.policyCatalogue);
  return { ...prepared, catalogue };
}

/** Return the already compiled native catalogue without rebuilding or copying its registrations. */
export function nativePolicyCatalogueForAccess(access: Access): PolicyCatalogue | undefined {
  const roles = resourceRoleCatalogue(access);
  return roles ? nativePolicyCatalogues.get(roles) : undefined;
}

/** Whether this exact action/type pair was admitted from the mounted native registrations. */
export function hasNativePolicyProfile(catalogue: PolicyCatalogue, action: string, resourceType: string): boolean {
  return catalogue.actionByName[action]?.resourceTypes.includes(resourceType) ?? false;
}

/** A point Resource omits its type, so only a single complete declaration is inferable.
 * The mounted subset must not make a multi-type declaration look unique. */
export function uniqueNativePolicyResourceType(catalogue: PolicyCatalogue, action: string): string | undefined {
  const types = completeDeclaredTypes.get(catalogue)?.get(action) ?? catalogue.actionByName[action]?.resourceTypes;
  return types?.length === 1 ? types[0] : undefined;
}

/** Only ordinary advice for an authenticated direct resource, with no qualified benefit. */
export function directViewerPolicy(catalogue: PolicyCatalogue) {
  return (action: string, resourceType: string, facts: PolicyFacts) => decidePolicy(
    catalogue,
    { action, resourceType, mode: 'ordinary', anonymous: false, hasPrincipal: false, authenticatedBenefit: false },
    facts,
  );
}

/** Evaluate ordinary and explicit forms from distinct SQL branches. `allowed` is intentionally absent. */
export function decideNativePermission(
  catalogue: PolicyCatalogue,
  input: Readonly<{
    action: string;
    resourceType: string;
    anonymous: boolean;
    hasPrincipal: boolean;
    authenticatedBenefit: boolean;
    scope: boolean;
    floor: boolean;
    mode: PolicyMode;
  }>,
  row: NativePermissionProjection,
): PolicyDecision {
  const explicit = input.mode === 'explicit';
  const actor = subject(row, explicit ? 'explicitActor' : 'actor');
  const principal = subject(row, explicit ? 'explicitPrincipal' : 'principal');
  const globalActor = subject(row, explicit ? 'explicitGlobalActor' : 'globalActor');
  const globalPrincipal = subject(row, explicit ? 'explicitGlobalPrincipal' : 'globalPrincipal');
  const facts: PolicyFacts = {
    standing: true,
    assignment: row.assignmentValid,
    deadlineLive: row.deadlineLive,
    scope: input.scope,
    localDenial: explicit ? row.explicitLocalDenied : row.localDenied,
    publicFloor: explicit ? false : input.floor,
    actor,
    ...(input.hasPrincipal ? { principal } : {}),
    global: {
      denial: explicit ? row.explicitGlobalDenied : row.globalDenied,
      actor: globalActor,
      ...(input.hasPrincipal ? { principal: globalPrincipal } : {}),
    },
  };
  return decidePolicy(
    catalogue,
    {
      action: input.action,
      resourceType: input.resourceType,
      mode: input.mode,
      anonymous: input.anonymous,
      hasPrincipal: input.hasPrincipal,
      authenticatedBenefit: input.authenticatedBenefit,
    },
    facts,
  );
}
