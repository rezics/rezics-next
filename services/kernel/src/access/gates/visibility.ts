import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../unavailable.ts';
import type { Pool } from 'pg';
import { remaining } from '../deadline.ts';
import {
  compileExposureCatalogue,
  exposureGroups,
  decideExposure,
  type ExposureCatalogue,
  type ExposureOperation,
} from '@rezics/access';
import { releaseOperationalTime } from '../../command/command.ts';
import { withBoundedReadConnection } from '../../database/pool.ts';
import { actionLabelOfMountedRoute, type MountedRoute } from '../../http/request.ts';
import { prepareReadDecisions, type Access, type Actor } from '../check.ts';
import { isInteractivePostGate } from '../contract/index.ts';
import { readNativeAccessTime } from '../native-time.ts';
import { GLOBAL_CONTEXT, requiresExplicitExposureGrant } from './catalogue.ts';
import { authorizeExposureGroup, exposureClientScope } from './admission.ts';
import { fixedGlobalResourceId, parseExposure, parseRequiredGroups } from './declaration.ts';
import openGroups from './open-groups.sql';

export type VisibleOperation = {
  readonly method: string;
  readonly path: string;
  readonly operationId: string;
  readonly action: string;
  readonly exposure: 'public' | `gate:${string}`;
  readonly requiredActions?: readonly string[];
  readonly requiredExposures?: readonly string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type MountedOperation = ExposureOperation & Readonly<{ fixedGlobalResourceId?: string }>;
type MountedCatalogue = Omit<ExposureCatalogue, 'operations'> & Readonly<{ operations: readonly MountedOperation[] }>;

/** Mounted contract operations. Hidden routes are omitted, matching the generated document. */
export function classifyExposureRoutes(routes: readonly MountedRoute[]): readonly MountedOperation[] {
  const operations: MountedOperation[] = [];
  for (const route of routes) {
    const detail = isRecord(route.hooks?.detail) ? route.hooks.detail : undefined;
    if (detail?.hide === true) continue;
    const exposure = parseExposure(detail);
    const fixedResourceId = exposure.kind === 'gate' && detail ? fixedGlobalResourceId(detail, route) : undefined;
    const operationId = detail?.operationId;
    if (typeof operationId !== 'string') throw new Error(`${route.method} ${route.path}: routes declare operationId`);
    const requirements = detail?.['x-required-exposures'];
    const requiredActions = detail?.['x-required-actions'];
    const requiredGroups = parseRequiredGroups(requirements, operationId, exposure);
    operations.push(
      Object.freeze({
        method: route.method.toUpperCase(),
        path: route.path,
        operationId,
        action: actionLabelOfMountedRoute(route),
        exposure,
        ...(requiredGroups && { requiredGroups }),
        ...(Array.isArray(requiredActions) && { requiredActions: Object.freeze([...requiredActions]) }),
        ...(fixedResourceId === undefined ? {} : { fixedGlobalResourceId: fixedResourceId }),
      }),
    );
  }
  return Object.freeze(operations);
}

const deploymentCatalogues = new WeakMap<readonly MountedRoute[], MountedCatalogue>();

/** Cache only immutable mounted policy facts; opening and authority observations remain request-local. */
export function mountedExposureCatalogue(routes: readonly MountedRoute[]): MountedCatalogue {
  let catalogue = deploymentCatalogues.get(routes);
  if (!catalogue) {
    catalogue = compileExposureCatalogue(classifyExposureRoutes(routes));
    deploymentCatalogues.set(routes, catalogue);
  }
  return catalogue;
}

type DiscoveryInput = {
  viewer: Actor;
  pool: Pool;
  access: Access;
  routes: readonly MountedRoute[];
  deadline: number;
  clock: () => Date;
};

/** One native decision per distinct in-scope fixed Global action, after exposure admission. */
async function checkFixedGlobalActions(
  input: DiscoveryInput,
  operations: readonly MountedOperation[],
  at: string,
): Promise<ReadonlySet<string>> {
  const { viewer, pool, deadline } = input;
  const allowed = new Set<string>();
  if (viewer.kind !== 'account') return allowed;
  const actions = new Set(
    operations.flatMap((operation) =>
      operation.fixedGlobalResourceId !== undefined && viewer.scopes.includes(operation.action)
        ? [operation.action]
        : [],
    ),
  );
  if (!actions.size) return allowed;
  const context = { pool, deadline };
  const time = await readNativeAccessTime(context, undefined, at);
  try {
    const resourceType = 'semantic.context';
    const decisions = await prepareReadDecisions(input.access, {
      actor: viewer,
      actions,
      typeActions: new Map([[resourceType, actions]]),
      context,
      time,
    });
    return await withBoundedReadConnection(pool, deadline, async (client) => {
      for (const action of actions) {
        const answer = await decisions.decide(client, { action, resourceType, ids: [GLOBAL_CONTEXT.id] }, time);
        if (answer[GLOBAL_CONTEXT.id]?.allowed === true) allowed.add(action);
      }
      requireAccessDeadline(deadline);
      return allowed;
    });
  } catch (error) {
    throwAccessUnavailable(error, deadline);
    throw error;
  } finally {
    releaseOperationalTime(time);
  }
}

/** Read openings and ask admission's formula once per closed group with an in-scope operation. */
function scoped(actor: Actor, operation: ExposureOperation, group: string): boolean {
  return (operation.requiredActions ?? [operation.action]).every((action) =>
    exposureClientScope(actor, group, action, operation.operationId),
  );
}

async function discover(input: DiscoveryInput): Promise<readonly ExposureOperation[]> {
  const catalogue = mountedExposureCatalogue(input.routes);
  const { viewer } = input;
  const operations =
    viewer.kind === 'account' && viewer.clientId === PERSONAL_AGENT_CLIENT_ID
      ? catalogue.operations.filter((op) => personalAgentAllows(viewer.scopes, op.operationId))
      : catalogue.operations;
  const scopedActions = new Map<string, string>();
  for (const operation of operations) {
    for (const group of exposureGroups(operation)) {
      if (!scopedActions.has(group) && scoped(input.viewer, operation, group))
        scopedActions.set(group, operation.action);
    }
  }
  const at = input.clock();
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('Invalid command clock');
  const instant = at.toISOString();
  const open = new Set<string>();
  const held = new Set<string>();
  requireAccessDeadline(input.deadline);
  const openableGroups = catalogue.groups.filter((group) => !requiresExplicitExposureGrant(group));
  if (openableGroups.length > 0) {
    remaining(input.deadline);
    await withBoundedReadConnection(
      input.pool,
      input.deadline,
      async (bounded) => {
        for (const row of await openGroups.run(bounded, { groups: openableGroups, at: instant })) {
          if (typeof row.group !== 'string') throw new Error('Open group read failed');
          open.add(row.group);
        }
      },
      {
        deadlineError: () => new AccessUnavailableError('deadline'),
        mapError(error) {
          throwAccessUnavailable(error);
          return error;
        },
        // The lifetime recognizes settled server errors; other query failures may leave IO active.
        isUncertainSettledQueryError: () => true,
      },
    );
  }
  const checkGrant = async (group: string, action: string) => {
    const gateAuthority = await authorizeExposureGroup({
      access: input.access,
      actor: input.viewer,
      group,
      clientAction: action,
      context: { pool: input.pool, deadline: input.deadline },
      at: instant,
    });
    if (gateAuthority) held.add(group);
  };
  // All pilot operations require reading. A normal Website session carries the scopes for
  // the other gates too, so avoid probing those accounts until the reader is enrolled.
  const audience = 'interactive_post_read';
  const audienceAction = scopedActions.get(audience);
  if (audienceAction) await checkGrant(audience, audienceAction);
  for (const [group, action] of scopedActions) {
    if (open.has(group) || group === audience || (isInteractivePostGate(group) && !held.has(audience))) continue;
    await checkGrant(group, action);
  }
  const exposed = operations.filter((operation) =>
    exposureGroups(operation).every(
      (group) =>
        decideExposure({
          exposure: { kind: 'gate', group },
          open: open.has(group),
          actor: input.viewer.kind,
          clientScope: scoped(input.viewer, operation, group),
          gateAuthority: held.has(group),
        }).allowed,
    ),
  );
  const qualified = await checkFixedGlobalActions(input, exposed, instant);
  return exposed.filter(
    ({ fixedGlobalResourceId, action }) => fixedGlobalResourceId === undefined || qualified.has(action),
  );
}

/** Mounted groups that are open or have at least one visible operation for this viewer. */
export async function admittedGroups(input: DiscoveryInput): Promise<readonly string[]> {
  const visible = await discover(input);
  return [...new Set(visible.flatMap(exposureGroups))].sort();
}

/** The mounted operations this viewer may use at the kernel clock. */
export async function visibleOperations(input: DiscoveryInput): Promise<readonly VisibleOperation[]> {
  return (await discover(input)).map((operation) => ({
    method: operation.method,
    path: operation.path,
    operationId: operation.operationId,
    action: operation.action,
    exposure: operation.exposure.kind === 'public' ? 'public' : `gate:${operation.exposure.group}`,
    ...(operation.requiredActions && { requiredActions: operation.requiredActions }),
    ...(operation.requiredGroups && { requiredExposures: operation.requiredGroups.map((group) => `gate:${group}`) }),
  }));
}
