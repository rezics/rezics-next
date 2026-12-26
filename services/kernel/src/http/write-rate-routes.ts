import { defineRateLimit, type RateLimitDeclaration } from './rate-limit.ts';

const composedRates = new WeakMap<object, ReadonlyMap<string, RateLimitDeclaration>>();

/** The mounted method and explicit operation semantics determine the default. Access scopes do not. */
export function isReadOnlyOperation(method: string, detail?: Record<string, unknown>): boolean {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) || detail?.['x-read-only'] === true;
}

type RateRoute = { method: string; path: string; hooks?: { detail?: unknown } };

export function declareKernelWriteRates(
  app: { routes: readonly RateRoute[] },
  routes: readonly RateRoute[] = app.routes,
): void {
  const rates = new Map(composedRates.get(app));
  const ordinaryWrite = defineRateLimit({ family: 'write', units: 1 });
  for (const route of routes) {
    const detail = route.hooks?.detail as Record<string, unknown> | undefined;
    const existing = detail?.['x-rate-limit'];
    if (existing !== undefined) {
      rates.set(`${route.method} ${route.path}`, existing as RateLimitDeclaration);
      continue;
    }
    if (isReadOnlyOperation(route.method, detail)) continue;
    rates.set(`${route.method} ${route.path}`, ordinaryWrite);
  }
  // Do not rely on mutations of Elysia's composed hook views surviving compilation.
  composedRates.set(app, rates);
}

/** Exact mounted identity only; consulted during catalogue construction, never per request. */
export function kernelWriteRateFor(
  app: object,
  route: { method: string; path: string },
): RateLimitDeclaration | undefined {
  return composedRates.get(app)?.get(`${route.method} ${route.path}`);
}
