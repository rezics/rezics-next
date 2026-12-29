import type { OperationCatalogue } from '@rezics/operations';
export { idempotencyKeyOf } from './idempotency-key.ts';
export { requestDigest, anonymousCommandTarget, anonymousRequestDigest } from '../command/request.ts';
import type { ActionCatalogue } from '../request/access.ts';
import { kernelWriteRateFor } from './write-rate-routes.ts';
export { BOOK_DETAIL_ADMISSION_HEADER, SESSION_HEADER, IDEMPOTENCY_HEADER } from './headers.ts';
export type { Admission } from './admission.ts';
export type { AdmissionYield, JobContext } from './job.ts';

/** Marks public uncharged handlers that enter the normal lane after authentication. */
export const requiresNativeAdmission = Symbol('requiresNativeAdmission');
/** The handler consumes the mounted write preflight inside its native permit. */
export const nativeWritePreflight = Symbol('nativeWritePreflight');

const ACTION_PATTERN = /^[a-z][a-z_]*:[a-z][a-z_]*$/;
const OPERATION_PATTERN = /^[a-z][a-z_]*\.[a-z][a-z_]*$/;
const RESOURCE_TYPE_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]*(?::[A-Za-z][A-Za-z0-9_.-]*)?$/;

export type MountedRoute = {
  method: string;
  path: string;
  hooks?: { detail?: unknown };
  requiresNormal?: boolean;
  inlineWritePreflight?: boolean;
};

type RouteApp = {
  routes: readonly MountedRoute[];
  '~map'?: { [method: string]: Record<string, unknown> | undefined };
  '~config'?: { strictPath?: boolean };
};

type RouteDeclaration = {
  action: string;
  anonymous: boolean;
  replay?: 'self-account-read';
  resourceTypes?: readonly string[];
  authority?: 'own-account';
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resourceTypesOf(route: MountedRoute, detail: Record<string, unknown>): readonly string[] | undefined {
  const value = detail['x-resource-types'];
  if (value === undefined) return undefined;
  const label = `${route.method.toUpperCase()} ${route.path}`;
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.some((type) => typeof type !== 'string' || !RESOURCE_TYPE_PATTERN.test(type)) ||
    new Set(value).size !== value.length
  )
    throw new Error(`${label}: x-resource-types must be a non-empty list of distinct resource type names`);
  return Object.freeze([...value]);
}

function declaration(route: MountedRoute): RouteDeclaration {
  const label = `${route.method.toUpperCase()} ${route.path}`;
  const detail = isRecord(route.hooks?.detail) ? route.hooks.detail : {};
  const action = actionLabelOfMountedRoute(route);

  const operationId = detail.operationId;
  if (typeof operationId !== 'string' || !OPERATION_PATTERN.test(operationId))
    throw new Error(`${label}: routes declare operationId as <resource>.<verb>`);

  const security = detail.security;
  if (!Array.isArray(security) || security.length === 0) throw new Error(`${label}: routes declare security`);
  const replay = detail['x-replay-authorization'];
  if (replay !== undefined && replay !== 'self-account-read')
    throw new Error(`${label}: unsupported x-replay-authorization`);

  const authority = detail['x-authority-anchor'];
  if (authority !== undefined && authority !== 'own-account')
    throw new Error(`${label}: unsupported x-authority-anchor`);
  const resourceTypes = resourceTypesOf(route, detail);
  return {
    action,
    anonymous: security.some((requirement) => isRecord(requirement) && Object.keys(requirement).length === 0),
    ...(replay === undefined ? {} : { replay }),
    ...(resourceTypes === undefined ? {} : { resourceTypes }),
    ...(authority === undefined ? {} : { authority }),
  };
}

const actionCatalogues = new WeakMap<object, ActionCatalogue>();

/** Bind the sealed Kernel's full declaration, including scopes with no public route. */
export function bindKernelActionCatalogue(app: RouteApp, actions: ActionCatalogue): void {
  actionCatalogues.set(app, actions);
}

/** Composes mounted routes with trusted native declarations, checking their agreement. */
export function actionCatalogue(app: RouteApp, nativeActions?: ActionCatalogue): ActionCatalogue {
  const cached = nativeActions === undefined ? actionCatalogues.get(app) : undefined;
  if (cached) return cached;
  const mounted = mountedCatalogues.get(app);
  if (mounted) return actionCatalogue(mounted, nativeActions);
  const declarations = [];
  for (const route of app.routes) {
    if (isRecord(route.hooks?.detail) && route.hooks.detail.hide === true) continue;
    declarations.push({ ...declaration(route), method: route.method, path: route.path });
  }
  const catalogue = composeActions(declarations, nativeActions);
  // Unsealed applications may still mount routes. Cache only the final snapshot.
  if (app instanceof MountedRouteCatalogue && nativeActions === undefined) actionCatalogues.set(app, catalogue);
  return catalogue;
}

/** The sealed application and the generated manifest share the same action composition rules. */
export function declaredActions(operations: OperationCatalogue, nativeActions: ActionCatalogue) {
  const actions = composeActions(
    operations.all().map((operation) => ({
      method: operation.method,
      path: operation.path,
      action: operation.action,
      anonymous: operation.audience === 'public',
      ...(operation.authority && { authority: operation.authority.anchor }),
      ...(operation.replayAuthorization && { replay: operation.replayAuthorization }),
      resourceTypes: operation.resourceTypes,
    })),
    nativeActions,
  );
  for (const { operationId, requiredActions } of operations.all()) {
    for (const action of requiredActions ?? []) {
      if (!actions.has(action)) throw new Error(`${operationId}: unknown required action ${action}`);
    }
  }
  return actions;
}

function composeActions(
  declarations: readonly (RouteDeclaration & { method: string; path: string })[],
  nativeActions?: ActionCatalogue,
): ActionCatalogue {
  const catalogue = new Map<
    string,
    {
      anonymous: boolean;
      replay?: 'self-account-read';
      authority?: 'own-account';
      'x-resource-types'?: readonly string[];
    }
  >(nativeActions);
  for (const { action, anonymous, replay, resourceTypes, authority, method, path } of declarations) {
    const previous = catalogue.get(action);
    const label = `${method.toUpperCase()} ${path}`;
    if (previous && previous.anonymous !== anonymous)
      throw new Error(`${label}: ${action} is declared with different security`);
    if (previous && previous.replay !== replay)
      throw new Error(`${label}: ${action} is declared with different replay authorization`);
    const declaredTypes = [...new Set([...(previous?.['x-resource-types'] ?? []), ...(resourceTypes ?? [])])].sort();
    const mountedAuthority = authority ?? previous?.authority;
    catalogue.set(action, {
      anonymous,
      ...(mountedAuthority === undefined ? {} : { authority: mountedAuthority }),
      ...(replay === undefined ? {} : { replay }),
      ...(declaredTypes.length ? { 'x-resource-types': declaredTypes } : {}),
    });
  }
  return catalogue;
}

/** A snapshot of server declarations, indexed by native method and matched template.
 * Construct only after composition; Elysia's routes getter composes hook views.
 * Request paths are never matched here: Elysia has already selected the route.
 */
export class MountedRouteCatalogue {
  readonly routes: readonly MountedRoute[];
  readonly #index = new Map<string, MountedRoute>();

  constructor(routes: readonly MountedRoute[], app?: RouteApp) {
    this.routes = routes.map((route) => {
      const detail = isRecord(route.hooks?.detail) ? { ...route.hooks.detail } : {};
      const composedRate = app && kernelWriteRateFor(app, route);
      if (detail['x-rate-limit'] === undefined && composedRate) detail['x-rate-limit'] = composedRate;
      const rate = detail['x-rate-limit'];
      if (isRecord(rate)) detail['x-rate-limit'] = Object.freeze({ ...rate });
      const requiresNormal =
        (requiresNativeAdmission in detail && detail[requiresNativeAdmission] === true) ||
        rate !== undefined ||
        (typeof detail['x-exposure'] === 'string' && detail['x-exposure'].startsWith('gate:'));
      const mounted = Object.freeze({
        requiresNormal,
        ...(nativeWritePreflight in detail && detail[nativeWritePreflight] === true && { inlineWritePreflight: true }),
        method: route.method.toUpperCase(),
        path: route.path,
        hooks: Object.freeze({ detail: Object.freeze(detail) }),
      });
      this.#index.set(`${mounted.method} ${mounted.path}`, mounted);
      return mounted;
    });
    Object.freeze(this.routes);
    // Native static handlers omit context.route. Index their actual router identities,
    // including encoded aliases and Elysia's non-strict trailing-slash aliases, once.
    const native = app?.['~map'];
    if (native) {
      const identities = new Map<unknown, MountedRoute>();
      for (const route of this.routes) {
        const method = route.method === 'ALL' ? '*' : route.method;
        const identity = native[method]?.[route.path];
        if (identity !== undefined) identities.set(identity, route);
      }
      for (const [method, paths] of Object.entries(native)) {
        for (const [path, identity] of Object.entries(paths ?? {})) {
          const route = identities.get(identity);
          if (!route) continue;
          this.#index.set(`${method} ${path}`, route);
          const loose = `${path}/`;
          if (!app?.['~config']?.strictPath && !native[method]?.[loose]) this.#index.set(`${method} ${loose}`, route);
        }
      }
    }
  }

  find(request: Request, matchedTemplate?: string): MountedRoute | undefined {
    // Static native handlers may omit route; their pathname is already the literal template.
    const path = matchedTemplate ?? new URL(request.url).pathname;
    return (
      this.#index.get(`${request.method.toUpperCase()} ${path}`) ??
      this.#index.get(`ALL ${path}`) ??
      this.#index.get(`* ${path}`)
    );
  }
}

const mountedCatalogues = new WeakMap<object, MountedRouteCatalogue>();

/** App instances and standalone stage route arrays have independent catalogue lifetimes. */
export function mountedRouteCatalogue(
  app: RouteApp | readonly MountedRoute[],
  routes?: readonly MountedRoute[],
): MountedRouteCatalogue {
  let catalogue = mountedCatalogues.get(app);
  if (!catalogue) {
    catalogue = new MountedRouteCatalogue(
      routes ?? (Array.isArray(app) ? app : (app as RouteApp).routes),
      Array.isArray(app) ? undefined : (app as RouteApp),
    );
    mountedCatalogues.set(app, catalogue);
  }
  return catalogue;
}

/** The action label is also available for errors before authorization is initialized. */
export function actionLabelOfMountedRoute(route: MountedRoute | undefined): string {
  if (!route) throw new Error('No matching mounted route declaration');
  const detail = isRecord(route.hooks?.detail) ? route.hooks.detail : {};
  const action = detail['x-action'];
  if (typeof action !== 'string' || !ACTION_PATTERN.test(action))
    throw new Error(`${route.method.toUpperCase()} ${route.path}: routes declare x-action as <resource>:<verb>`);
  return action;
}

export function actionOfMountedRoute(route: MountedRoute | undefined): string {
  if (!route) throw new Error('No matching mounted route declaration');
  return declaration(route).action;
}

/** Finds and validates Elysia's mounted route, never routing a parameterized URL again. */
export function actionForRequest(app: RouteApp, request: Request, routePath?: string): string {
  return actionOfMountedRoute(mountedRouteCatalogue(app).find(request, routePath));
}
