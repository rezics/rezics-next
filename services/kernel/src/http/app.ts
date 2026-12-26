import { memoizedValue } from '../memoized.ts';
import { Elysia, t, ValidationError } from 'elysia';
import { classifyUnavailability, throwAccessUnavailable } from '../access/unavailable.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { withPublicBodyObservation } from './public-representation.ts';
import { randomBytes } from 'node:crypto';
import { channel } from 'node:diagnostics_channel';
import type { Pool } from 'pg';
import type { TSchema } from 'typebox';
import { Compile } from 'typebox/compile';
import { deriveAccess } from '../access/derived-access.ts';
import { createAccess } from '../access/factory.ts';
import { admitExposure, PlatformClosedError } from '../access/gates/admission.ts';
import { withConnection } from '../database/pool.ts';
import { httpPoolRequests } from '../database/http-pool.ts';
import {
  accessCheck,
  accessCommandAuthorization,
  actorOf,
  AuthenticationError,
  type Access,
  type AccessFactory,
  type Resource,
} from '../request/access.ts';
import { decodeSession, encodeSession, mergeSession, type SessionComponent } from '../tokens/session.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { Admission, ADMISSION_LIMITS, type AdmissionYield } from './admission.ts';
import { AdmissionRefusal } from './problem-error.ts';
import { customMethodPath, customMethodVerb } from './custom-method.ts';
import { kernelTelemetryEnabled, noteKernelRoute, observeKernelRequest } from '../telemetry.ts';
import { logInternalError, PROBLEM_TYPE_BASE, ProblemError, problemResponse } from './problem.ts';
import {
  actionCatalogue,
  actionLabelOfMountedRoute,
  actionOfMountedRoute,
  mountedRouteCatalogue,
  type MountedRoute,
  type MountedRouteCatalogue,
  SESSION_HEADER,
} from './request.ts';
import healthCheck from './health.sql';
import { createWriteRateLimiter, type WriteRateLimiter } from '../access/write-rate.ts';
import { createWriteRateStage, type WriteRateStageOptions } from '../access/write-rate-stage.ts';
import { withCommandTiming } from '../command/timing.ts';
import { deadlineFor, httpRequestDeadline, withRequestDeadline } from '../request/deadline.ts';
import { measurePostHistoryPhase, withPostHistoryTiming } from '../request/post-history-timing.ts';
import {
  bindIngressBodyBudget,
  bodyLimitOf,
  bodyModeOf,
  ingressBodyRefusal,
  parseBoundedBody,
  releaseIngressBody,
  reserveIngressBody,
  DEFAULT_BODY_LIMIT,
  MAX_BODY_LIMIT,
  IngressBodyBudget,
} from './body.ts';

const admissionRejections = channel('rezics.http.admission.rejection');
const searchOperations = new Set([
  'subject.search',
  'subject.facets',
  'subject.search_chapters',
  'subject.chapter_facets',
  'subject.suggest',
  'trending_searches.list',
  'knowledge_document.discover',
  'search.profile_contributions',
]);

export function REQUEST_DEADLINE_MS() {
  return memoizedValue(REQUEST_DEADLINE_MS, () => DEFAULT_REQUEST_DEADLINE_MS);
}

export function createApp({
  pool,
  healthPool = pool,
  requestDeadlineMs = REQUEST_DEADLINE_MS(),
  admission: listener = new Admission(),
  prepareJsonBodies = [],
  ingressBody,
  access = createAccess,
  tokens,
  writeRate = createWriteRateLimiter(),
  rateAttribution,
  ratePeer,
  clock,
}: {
  pool: Pool;
  healthPool?: Pool;
  requestDeadlineMs?: number;
  admission?: Admission;
  /** Operation IDs whose unchanged raw JSON checks the listener prepares before accepting traffic. */
  prepareJsonBodies?: readonly string[];
  ingressBody?: { permits: number; queue: number; shared?: SharedArrayBuffer };
  access?: Access | AccessFactory;
  tokens?: KeyRing;
  writeRate?: WriteRateLimiter;
  rateAttribution?: WriteRateStageOptions;
  /** Trusted transport attribution; never a request header resolver. */
  ratePeer?: (request: Request) => string | undefined;
  /** The kernel's single domain clock, shared by request admission and commands. */
  clock?: () => Date;
}) {
  if (!Number.isFinite(requestDeadlineMs) || requestDeadlineMs <= 0)
    throw new TypeError('Request deadline must be positive milliseconds');
  const sessions = httpPoolRequests(pool);
  const requestClock = clock ?? (() => new Date());
  const sessionKeys = tokens ?? { current: 1, keys: new Map([[1, new Uint8Array(randomBytes(32))]]) };
  const rateStage = createWriteRateStage(writeRate, rateAttribution);
  let socketPeer: (request: Request) => string | undefined = () => undefined;
  const originalRequests = new WeakMap<Request, Request>();
  const requestIds = new WeakMap<Request, string>();
  const jsonBodyChecks = new Map<string, { optional: boolean; compile: () => ReturnType<typeof Compile> }>();
  const invalidJsonBodies = new WeakMap<Request, ValidationError>();
  const boundedBodyErrors = new WeakMap<Request, unknown>();
  // Undefined means "try the next parser" to Elysia. Preserve an absent wire
  // body through parsing, then restore it before the route's schema checks.
  const absentBody = Symbol('absent request body');
  let bodyBudget: IngressBodyBudget;
  const selfParsingRoutes = new Set([
    'POST /v1/threads',
    'POST /v1/threads/:id/posts',
    'POST /v1/posts/:id/revisions',
    'POST /v1/reports',
    'POST /v1/sourceFences/$takedown',
    'POST /v1/media/:id/$takeDown',
    'POST /v1/webhooks/stripe',
  ]);
  let mountedApp: { routes: readonly { method: string; path: string; hooks?: { detail?: unknown } }[] };
  let catalogue: MountedRouteCatalogue;
  const pendingWritePreflights = new WeakMap<Request, () => Promise<void>>();
  function runWritePreflight(request: Request) {
    const preflight = pendingWritePreflights.get(request);
    if (!preflight) throw new Error('Mounted write preflight is absent or already consumed');
    pendingWritePreflights.delete(request);
    return preflight();
  }
  const matchedRoutes = new WeakMap<Request, MountedRoute | undefined>();
  const mountedFor = (request: Request, route?: string): MountedRoute | undefined => {
    if (!matchedRoutes.has(request)) {
      const mounted = catalogue.find(request, route);
      matchedRoutes.set(request, mounted);
      if (mounted && kernelTelemetryEnabled()) noteKernelRoute(customMethodPath(mounted.path), idFor(request));
    }
    return matchedRoutes.get(request);
  };
  let resolvedAccess: Access | undefined;
  const accessForApp = (): Access => {
    if (typeof access !== 'function') return access;
    if (!resolvedAccess) {
      // Routes are mounted after createApp returns, so build access on its first use.
      resolvedAccess = access({ actions: actionCatalogue(catalogue) });
    }
    return resolvedAccess;
  };
  const idFor = (request: Request): string => {
    let id = requestIds.get(request);
    if (!id) {
      id = Bun.randomUUIDv7();
      requestIds.set(request, id);
    }
    return id;
  };

  const app = new Elysia()
    .onRequest(({ request, set }) => {
      idFor(request);
      bindIngressBodyBudget(request, bodyBudget);
      if (new URL(request.url).pathname === '/v1/viewerActions') set.headers['cache-control'] = 'private, no-store';
    })
    .onParse('global', async ({ request, route }) => {
      const mounted = mountedFor(request, route);
      if (!mounted) return;
      const key = `${mounted.method.toUpperCase()} ${mounted.path}`;
      if (selfParsingRoutes.has(key)) return;
      const detail = mounted.hooks?.detail as Record<string, unknown> | undefined;
      const limit = bodyLimitOf(detail);
      try {
        reserveIngressBody(request, limit);
        const body = await parseBoundedBody(request, limit, bodyModeOf(detail));
        return body === undefined ? absentBody : body;
      } catch (error) {
        boundedBodyErrors.set(request, error);
        return {};
      }
    })
    .onAfterResponse(({ request }) => releaseIngressBody(request))
    .onError('global', ({ error, request, route }) => {
      let action: string | undefined;
      let mounted: MountedRoute | undefined;
      try {
        mounted = mountedFor(request, typeof route === 'string' ? route : undefined);
        action = actionLabelOfMountedRoute(mounted);
      } catch {
        mounted = undefined;
        action = undefined;
      }
      if (error instanceof PlatformClosedError) {
        const read = action?.endsWith(':read') === true;
        const effectStatus =
          read || ['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase()) ? 'not_applicable' : 'not_applied';
        const detail = mounted?.hooks?.detail as { 'x-private-response'?: boolean } | undefined;
        const headers = new Headers({ 'content-type': 'application/problem+json' });
        if (detail?.['x-private-response'] === true) headers.set('cache-control', 'private, no-store');
        return new Response(
          JSON.stringify({
            type: `${PROBLEM_TYPE_BASE}platform_closed`,
            title: 'Platform Closed',
            status: 403,
            code: 'platform_closed',
            retryable: false,
            effect_status: effectStatus,
            request_id: idFor(request),
          }),
          { status: 403, headers },
        );
      }
      // Native validation can fail before beforeHandle; retain the original body pointers.
      const bodyError = error instanceof ValidationError ? invalidJsonBodies.get(request) : undefined;
      // Elysia can replace an owner parser's overload with a generic ParseError.
      const cause = ingressBodyRefusal(request) ?? bodyError ?? error;
      const problem = problemResponse(cause, {
        method: request.method,
        id: idFor(request),
        route: mounted?.path ?? (typeof route === 'string' ? route : undefined),
        observeWalkSubject: request.headers.get('x-rezics-walk-subject-read') === 'source-scheme',
        ...(action ? { action } : {}),
      });
      // Log hidden server failures, including unavailable native dependencies, never request content.
      if (
        problem.status === 500 ||
        (problem.status === 503 &&
          (!(cause instanceof ProblemError) || cause.code === 'overloaded') &&
          classifyUnavailability(cause) !== 'deadline')
      ) {
        logInternalError({
          requestId: idFor(request),
          method: request.method,
          route: mounted?.path ?? (typeof route === 'string' ? route : undefined),
          cause,
          ...(problem.status === 503 ? { event: 'dependency_unavailable' as const } : {}),
        });
      }
      const detail = mounted?.hooks?.detail as { 'x-private-response'?: boolean } | undefined;
      if (new URL(request.url).pathname === '/v1/viewerActions' || detail?.['x-private-response'] === true)
        problem.headers.set('cache-control', 'private, no-store');
      // Report only the terminal decision, in the rejected caller's context.
      // A queue displacement can originate in an unrelated incoming request.
      if (admissionRejections.hasSubscribers && cause instanceof AdmissionRefusal) {
        const { lane, stage, reason } = cause.admission;
        admissionRejections.publish({ lane, stage, reason });
      }
      return problem;
    })
    .onTransform('global', (context) => {
      if (context.body === absentBody) context.body = undefined;
      const { body, request, route } = context;
      const boundedError = boundedBodyErrors.get(request);
      if (boundedError !== undefined) {
        boundedBodyErrors.delete(request);
        throw boundedError;
      }
      const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
      if (mediaType !== 'application/json' && !mediaType?.endsWith('+json')) return;
      const mounted = mountedFor(request, route);
      const detail = mounted?.hooks?.detail as Record<string, unknown> | undefined;
      if (bodyModeOf(detail) === 'raw') return;
      const validation = mounted && jsonBodyChecks.get(`${mounted.method} ${mounted.path}`);
      if (body === undefined && validation?.optional) return;
      const check = validation?.compile();
      if (check && !check.Check(body))
        invalidJsonBodies.set(request, new ValidationError('body', body, check.Errors(body), check.Type()));
    })
    .onBeforeHandle('global', ({ request }) => {
      // Parsing transforms can report size limits first; retain errors from before coercion.
      const error = invalidJsonBodies.get(request);
      if (error) throw error;
    })
    .derive(async ({ request, route, set }) => {
      const mounted = mountedFor(request, route);
      // Select before bearer verification. Grouped work can replace the job context, but keeps this scheduler.
      const operation = (mounted?.hooks?.detail as { operationId?: string } | undefined)?.operationId;
      const search = !!operation && searchOperations.has(operation);
      sessions?.select(request.method, search);
      const admission = listener.search && search ? listener.search : listener;
      // Verification, writer selection and Normal entry all spend the same
      // arrival budget. Never restart the service allowance after a queue.
      const deadline = deadlineFor(requestDeadlineMs);
      const job = {
        deadline,
        signal: request.signal,
        ...(operation === 'subject.create' && { admitBy: deadline - Math.floor(requestDeadlineMs / 4) }),
      };
      const actor =
        request.headers.get('authorization') === null || invalidJsonBodies.has(request)
          ? { kind: 'anonymous' as const }
          : await admission.verify(job, mounted?.requiresNormal === true, () =>
              measurePostHistoryPhase('authentication', async () => {
                try {
                  // DPoP signs the public URL, before the custom method router rewrites :verb.
                  return await actorOf(accessForApp(), originalRequests.get(request) ?? request, {
                    pool,
                    deadline: job.deadline,
                    signal: job.signal,
                  });
                } catch (error) {
                  throwAccessUnavailable(error, job.deadline);
                  if (job.signal.aborted && Object.is(error, job.signal.reason)) throw error;
                  if (error instanceof AuthenticationError || error instanceof ProblemError) throw error;
                  throw new AuthenticationError(401, 'Bearer error="invalid_token"');
                }
              }),
            );

      if (actor.kind === 'account' && job.signal.aborted) {
        throwAccessUnavailable(job.signal.reason, job.deadline);
        job.signal.throwIfAborted();
      }
      const scope = actor.kind === 'account' ? `account:${actor.accountId}` : 'anonymous';
      const encoded = request.headers.get(SESSION_HEADER);
      let components = encoded === null ? [] : (decodeSession(sessionKeys, scope, encoded) ?? []);
      const session = {
        get components(): SessionComponent[] {
          return components;
        },
        record(component: SessionComponent): void {
          components = mergeSession(components, component);
          set.headers[SESSION_HEADER] = encodeSession(sessionKeys, scope, components);
        },
      };

      const permission = (permit?: AdmissionYield) => {
        const currentAccess = accessForApp();
        const action = actionOfMountedRoute(mountedFor(request, route));
        const context = { pool, deadline: job.deadline };
        const prepare = currentAccess.prepare;
        const checkedAccess = deriveAccess(currentAccess, {
          ...(prepare
            ? {
                prepare: (preparedActor, preparedAction, preparedResource, received) =>
                  admission.prepare(
                    job,
                    () => prepare.call(currentAccess, preparedActor, preparedAction, preparedResource, received),
                    permit,
                  ),
              }
            : {}),
        });
        return { checkedAccess, action, context };
      };
      return {
        admission,
        runWritePreflight,
        job,
        actor,
        session,
        authorize: (resource: Resource, permit?: AdmissionYield) => {
          const { checkedAccess, action, context } = permission(permit);
          return accessCheck(checkedAccess, actor, action, resource, context);
        },
        authorizeCommand: (resource: Resource, denied: () => Error) => {
          const { checkedAccess, action, context } = permission();
          return accessCommandAuthorization(checkedAccess, actor, action, resource, context, denied);
        },
      };
    })
    .onBeforeHandle('global', async ({ request, route, body, actor, job, server, admission }) => {
      const original = originalRequests.get(request) ?? request;
      const mounted = mountedFor(request, route);
      const detail = mounted?.hooks?.detail as Record<string, unknown> | undefined;
      const gated = typeof detail?.['x-exposure'] === 'string' && detail['x-exposure'].startsWith('gate:');
      if (
        !gated &&
        ['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
        detail?.['x-action'] === undefined &&
        detail?.['x-rate-limit'] === undefined
      )
        return;
      const preflight = async () => {
        await measurePostHistoryPhase('exposure', () =>
          admitExposure({
            pool,
            access: accessForApp,
            actor,
            route: mounted,
            deadline: job.deadline,
            clock: requestClock,
          }),
        );
        // Preserve exposure admission's normal refusal, then require the acting
        // account and exact credential scope before a domain-state refusal.
        // The command still evaluates its full native own-account permission.
        if (detail?.['x-authority-anchor'] === 'own-account') {
          if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
          if (!actor.scopes.includes(actionLabelOfMountedRoute(mounted))) throw new ProblemError('forbidden');
        }
        await rateStage({
          request,
          route,
          body,
          mounted,
          context: { pool, actor, deadline: job.deadline },
          peer: ratePeer ? ratePeer(original) : (server?.requestIP(original)?.address ?? socketPeer(original)),
        });
      };
      // Public routes without a rate declaration only validate local metadata and credentials here.
      // Their handler owns admission for its native work.
      if (mounted?.inlineWritePreflight) pendingWritePreflights.set(request, preflight);
      else if (gated || detail?.['x-rate-limit'] !== undefined) await admission.run('normal', job, preflight);
      else await preflight();
    })
    .get('/health', { detail: { hide: true, ...{ 'x-exposure': 'public' } } }, async ({ admission: lanes, job }) => {
      try {
        await lanes.run('reserved', job, () =>
          withConnection(healthPool, async (client) => {
            await healthCheck.run(client, {});
          }),
        );
        return { status: 'ok' as const };
      } catch {
        throw new ProblemError('dependency_unavailable');
      }
    });
  mountedApp = app;
  socketPeer = (request) => app.server?.requestIP(request)?.address;
  app.wrap((handle) => {
    // Elysia 2.0.0-rc.0 applies coerceBody even with normalize:false.
    // Keep the original wire checks before coercion. Only selected operations pay compilation at startup.
    const routes = app.routes;
    jsonBodyChecks.clear();
    for (const { method, path, hooks } of routes) {
      const schemas: TSchema[] = [];
      for (const declaration of [hooks, ...(hooks?.schemas ?? [])]) {
        let schema = declaration?.body;
        if (typeof schema === 'string') schema = app.models[schema as keyof typeof app.models];
        if (!schema) continue;
        if ('~standard' in schema) {
          const input = schema['~standard'].jsonSchema?.input;
          if (!input) continue;
          schema = input({ target: 'draft-2020-12' }) as TSchema;
        }
        schemas.push(schema as TSchema);
      }
      if (schemas.length) {
        let check: ReturnType<typeof Compile> | undefined;
        const compile = () =>
          (check ??= Compile(app.models, schemas.length === 1 ? schemas[0]! : t.Intersect(schemas)));
        jsonBodyChecks.set(`${method} ${path}`, {
          optional: schemas.every((schema) => '~optional' in schema && schema['~optional'] === true),
          compile,
        });
        const operation = (hooks?.detail as { operationId?: string } | undefined)?.operationId;
        if (operation && prepareJsonBodies.includes(operation)) compile();
      }
    }
    catalogue = mountedRouteCatalogue(mountedApp, routes);
    const verbs = new Set<string>();
    let largest = Math.max(DEFAULT_BODY_LIMIT, MAX_BODY_LIMIT());
    for (const route of catalogue.routes) {
      const verb = customMethodVerb(route.path);
      if (verb !== undefined) verbs.add(verb);
      largest = Math.max(largest, bodyLimitOf(route.hooks?.detail as Record<string, unknown> | undefined));
    }
    bodyBudget ??= new IngressBodyBudget(
      ((ingressBody?.permits ?? ADMISSION_LIMITS.permits) + (ingressBody?.queue ?? ADMISSION_LIMITS.queue)) *
        DEFAULT_BODY_LIMIT +
        2 * largest,
      ingressBody?.shared,
    );
    async function handleBodyRequest(request: Request) {
      try {
        return await handle(request);
      } finally {
        // Elysia can skip its after-response hook when an aborted request leaves parsing or admission.
        if (request.signal.aborted) releaseIngressBody(request);
      }
    }
    const dispatch = (request: Request) => (request.body === null ? handle(request) : handleBodyRequest(request));
    const handleMountedRequest = sessions ? (request: Request) => sessions.run(() => dispatch(request)) : dispatch;
    function handleTimedRequest(request: Request) {
      return withCommandTiming(() => {
        // The outer envelope is wall time. deadlineFor would inherit a leaked ALS
        // from a held sibling request and starve later commands of their budget.
        const deadline = httpRequestDeadline(request, requestDeadlineMs);
        return withRequestDeadline(deadline, () => {
          const url = new URL(request.url);
          const path = url.pathname;
          // Also refuse encoded dollar signs so router aliases cannot expose internal routes.
          if (/\/(?:\$|%24)/i.test(path))
            return problemResponse(new ProblemError('not_found'), { method: request.method, id: idFor(request) });

          const colon = path.lastIndexOf(':');
          if (colon > path.lastIndexOf('/') && verbs.has(path.slice(colon + 1))) {
            url.pathname = `${path.slice(0, colon)}/$${path.slice(colon + 1)}`;
            // Passing Request as init tees its stream and pulls before ingress admission.
            // Forward the body itself so the bounded reader remains its only consumer.
            const rewritten = new Request(url, {
              method: request.method,
              headers: request.headers,
              body: request.body,
              signal: request.signal,
              cache: request.cache,
              credentials: request.credentials,
              integrity: request.integrity,
              keepalive: request.keepalive,
              mode: request.mode,
              redirect: request.redirect,
              referrer: request.referrer,
              referrerPolicy: request.referrerPolicy,
              duplex: 'half',
            } as RequestInit);
            originalRequests.set(rewritten, request);
            return withPostHistoryTiming(undefined, () => handleMountedRequest(rewritten));
          }
          const history = request.method === 'GET' && /^\/v1\/posts\/[^/]+\/revisions\/?$/u.test(path);
          return withPostHistoryTiming(history ? deadline : undefined, () => handleMountedRequest(request));
        });
      });
    }
    return (request) =>
      observeKernelRequest(request, () => {
        if (request.method !== 'GET') return handleTimedRequest(request);
        return withPublicBodyObservation(request, () => handleTimedRequest(request)).then((response) => {
          // Elysia short-circuits aborted routes with an empty 200, even after
          // a read rejected. Preserve the failed attempt for in-process callers
          // and HTTP telemetry without reentering the route or changing writes.
          if (!request.signal.aborted || response.status !== 200 || response.body !== null) return response;
          const failure = problemResponse(new ProblemError('deadline_exceeded'), {
            method: request.method,
            id: idFor(request),
          });
          failure.headers.set('cache-control', 'private, no-store');
          return failure;
        });
      });
  });
  return app;
}
