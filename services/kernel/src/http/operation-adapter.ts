import { createOperationCatalogue, type OperationCatalogue } from '@rezics/operations';
import { kernelWriteRateFor } from './write-rate-routes.ts';
import type { MountedRoute } from './request.ts';

/** The native mount owns each operation. The catalogue is a projection, never a second list of routes. */
export function mountedOperations(
  routes: readonly MountedRoute[],
  host?: { app: object; owners?: OperationCatalogue },
): OperationCatalogue {
  const declarations: unknown[] = [];
  for (const route of routes) {
    const hooks = route.hooks as Record<string, unknown> | undefined;
    const detail = hooks?.detail as Record<string, unknown> | undefined;
    if (detail?.hide === true) continue;
    const id = detail?.operationId;
    if (!detail || typeof id !== 'string' || !Array.isArray(detail.security))
      throw new Error(`${route.method} ${route.path}: operationId and security are required`);
    const security = detail.security.map((requirement: unknown) => {
      if (!requirement || typeof requirement !== 'object' || Array.isArray(requirement))
        throw new Error(`${id}: invalid security alternative`);
      const schemes = Object.keys(requirement);
      if (schemes.length === 0) return { scheme: 'anonymous' };
      if (schemes.length !== 1 || schemes[0] !== 'bearerAuth') throw new Error(`${id}: unsupported security scheme`);
      return { scheme: 'bearerAuth' };
    });
    const owner = host?.owners?.get(id);
    const contracts = owner?.contracts ?? {
      response: id + '.response',
      ...Object.fromEntries(
        ['params', 'query', 'headers', 'body']
          .filter((slot) => hooks?.[slot] !== undefined)
          .map((slot) => [slot, id + '.' + slot]),
      ),
    };
    declarations.push({
      operationId: id,
      method: route.method.toUpperCase(),
      path: route.path,
      action: detail['x-action'],
      exposure: detail['x-exposure'],
      audience: security.some(({ scheme }) => scheme === 'anonymous') ? 'public' : 'account',
      security,
      contracts,
      resourceTypes: detail['x-resource-types'] ?? [],
      replayAuthorization: detail['x-replay-authorization'],
      ...(detail['x-authority-anchor'] !== undefined && {
        authority: { anchor: detail['x-authority-anchor'], resourceTypes: detail['x-authority-resource-types'] },
      }),
      rateLimit: (host && kernelWriteRateFor(host.app, route)) ?? detail['x-rate-limit'],
      readOnly: detail['x-read-only'],
      privateResponse: detail['x-private-response'] === false ? undefined : detail['x-private-response'],
      bodyMode: detail['x-body-mode'],
      requiresMount: detail['x-requires-mount'],
      requiredActions: detail['x-required-actions'],
      requiredExposures: detail['x-required-exposures'],
    });
  }
  return createOperationCatalogue(declarations);
}
