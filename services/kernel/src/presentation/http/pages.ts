import { pairGlobalReadPreparation } from '../../access/global-read-preparation.ts';
import { memoizedValue } from '../../memoized.ts';
import { withHeaders } from '@elysia/openapi';
import {
  PROFILE_ROUTE_MAX_LENGTH,
  PROFILE_ROUTE_PATTERN,
  BOOK_REVIEW_STAR_BANDS,
  SUBJECT_REVIEW_TITLE_LIMIT,
  PROFILE_FORMAT,
  VIEWS,
  type PresentationProfile,
  parseSubjectReviewQuery,
  type View,
} from '@rezics/composition';
import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import type { Static } from 'typebox';
import type { OpenAPIV3 } from 'openapi-types';
import type { Pool } from 'pg';
import { extendPageResponseSchema } from './page-contract.ts';
import type { createApp } from '../../http/route-metadata.ts';
import { customMethod, customMethodPath } from '../../http/custom-method.ts';
import { ProblemError, problemSchema, type FieldError } from '../../http/problem.ts';
import { createAccess } from '../../access/factory.ts';
import { actionCatalogue, SESSION_HEADER } from '../../http/request.ts';
import type { Access, AccessFactory } from '../../request/access.ts';
import { GLOBAL_CONTEXT } from '../../semantic/definitions.ts';
import { globalReadEligibility } from '../../semantic/eligibility.ts';
import { createBookPagePublication } from '../../search/book-page-publication.ts';
import { openBookCatalogue } from '../../search/http/catalogue-search.ts';
import type { SearchServiceContract } from '../../search/service-contract.ts';
import { LANGUAGE, validateHitOptions } from '../../search/hits.ts';
import type { SessionComponent } from '../../tokens/session.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import { profileSnapshot, ProfileInputError } from '../profile-cache.ts';
import { presentationApplication } from '../page-application.ts';
import type { PageTarget, PageWireResult } from '../page-contract.ts';
export { PageResponseSchema, extendPageResponseSchema } from './page-contract.ts';

function resource() {
  return memoizedValue(resource, () => ({ route: 0, id: GLOBAL_CONTEXT }));
}
const closed = { additionalProperties: false } as const;
function pageSchemas() {
  return memoizedValue(pageSchemas, () => {
    const identifier = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
    const view = t.Unsafe<View>(t.Union(VIEWS.map((name) => t.Literal(name))));
    const node = t.String({ pattern: '^[A-Za-z0-9_-]{1,64}$' });
    const reviewQuery = t.Object(
      {
        q: t.Optional(t.String({ minLength: 1, maxLength: SUBJECT_REVIEW_TITLE_LIMIT })),
        reviewTagId: t.Optional(identifier),
        ratingQuestionId: t.Optional(identifier),
        stars: t.Optional(t.Union(BOOK_REVIEW_STAR_BANDS.map((stars) => t.Literal(stars)))),
      },
      { ...closed, minProperties: 1 },
    );
    const targets = {
      subject: t.Object(
        {
          subject: identifier,
          realm: t.Optional(identifier),
          board: t.Optional(identifier),
          view: t.Optional(view),
          sort: t.Optional(
            t.Union([t.Literal('newest'), t.Literal('oldest')], { description: 'For discussion and reviews.' }),
          ),
          reviewQuery: t.Optional(reviewQuery),
        },
        {
          ...closed,
          dependentSchemas: {
            sort: { required: ['view'], properties: { view: { enum: ['discussion', 'reviews'] } } },
            reviewQuery: { required: ['view'], properties: { view: { const: 'reviews' } } },
          },
        },
      ),
      route: t.Object(
        { route: t.String({ pattern: PROFILE_ROUTE_PATTERN, maxLength: PROFILE_ROUTE_MAX_LENGTH }) },
        closed,
      ),
      account: t.Object(
        { account: t.String({ pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$' }), view: t.Optional(view) },
        closed,
      ),
    };
    const pageTarget = t.Union([targets.subject, targets.route, targets.account]);
    const pageFields = {
      target: pageTarget,
      languages: t.Optional(
        t.Array(t.String({ pattern: LANGUAGE.source, maxLength: 35 }), { minItems: 1, maxItems: 8, uniqueItems: true }),
      ),
      continuation: t.Optional(t.Object({ node, cursor: t.String({ minLength: 1 }) }, closed)),
      stream: t.Optional(node),
    };
    const pageRequest = t.Object(
      {
        ...pageFields,
        overviewAddress: t.Optional(
          t.Object(
            {
              locale: t.String({ pattern: '^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$' }),
              slug: t.String({ maxLength: 128 }),
              unlabelled: t.String({ maxLength: 128 }),
            },
            { ...closed, description: 'Anonymous Subject overview without a continuation or redirect.' },
          ),
        ),
      },
      closed,
    );
    const previewRequest = t.Object(
      {
        ...pageFields,
        profile: t.Unsafe<PresentationProfile>(
          t.Object(
            {
              format: t.Literal(PROFILE_FORMAT),
              generic: t.Object({}),
              bases: t.Array(t.Object({ base: t.String() })),
              types: t.Array(t.Object({ type: t.String() })),
              routes: t.Array(t.Object({ route: t.String() })),
            },
            closed,
          ),
        ),
      },
      closed,
    );

    return { pageRequest, previewRequest, pageTarget, targets, validator: Compile(pageRequest) };
  });
}
type PageRequest = Static<ReturnType<typeof pageSchemas>['pageRequest']>;
type PreviewRequest = Static<ReturnType<typeof pageSchemas>['previewRequest']>;
function unauthorized() {
  return memoizedValue(unauthorized, () => problemSchema('authentication_required', 'invalid_credentials'));
}
function pageResponse() {
  return memoizedValue(pageResponse, () => {
    const address = t.Object(
      { id: t.String(), labels: t.Record(t.String(), t.String()), originalLanguage: t.Optional(t.String()) },
      closed,
    );
    return t.Union([
      extendPageResponseSchema({
        overviewAddress: t.Optional(address),
        overviewTypeFrame: t.Optional(
          t.Union([
            t.Object(
              {
                typeId: t.String(),
                label: t.String(),
                language: t.Union([t.String(), t.Null()]),
                coverRatio: t.Optional(t.String()),
                schemaOrgType: t.Optional(t.String()),
              },
              closed,
            ),
            t.Null(),
          ]),
        ),
      }),
      t.Object({ overviewAddress: address }, closed),
    ]);
  });
}
function draftResponse() {
  return memoizedValue(draftResponse, () =>
    extendPageResponseSchema({
      draft: t.Object({ digest: t.String(), target: pageSchemas().pageTarget, advice: t.Literal('allowed') }, closed),
    }),
  );
}
const pageRedirect = t.Object({ redirect: t.Object({ from: t.String(), to: t.String() }, closed) }, closed);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function segment(value: string): string {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}

function reject(errors: FieldError[]): never {
  const sorted = [...errors].sort((left, right) =>
    left.pointer < right.pointer ? -1 : left.pointer > right.pointer ? 1 : 0,
  );
  throw new ProblemError('invalid_request', { errors: sorted });
}

/** Validate the effective body, after a redirect replaces its target. Keep errors on the selected branch. */
function readPageInput(input: unknown): { target: PageTarget } & Omit<PageRequest, 'target'> {
  const { targets, pageRequest, validator } = pageSchemas();
  if (!isRecord(input)) reject([{ pointer: '', code: 'invalid_type' }]);
  const errors: FieldError[] = [];
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(pageRequest.properties, key))
      errors.push({ pointer: '/' + segment(key), code: 'unknown_field' });
  }
  const target = input.target;
  if (!isRecord(target)) {
    errors.push({ pointer: '/target', code: Object.hasOwn(input, 'target') ? 'invalid_type' : 'required' });
    reject(errors);
  }
  const named = (Object.keys(targets) as (keyof typeof targets)[]).filter((key) => Object.hasOwn(target, key));
  if (named.length !== 1) reject([...errors, { pointer: '/target', code: 'invalid_type' }]);
  const kind = named[0]!;
  for (const key of Object.keys(target)) {
    const pointer = '/target/' + segment(key);
    if (key === 'sort' && (kind !== 'subject' || (target.view !== 'reviews' && target.view !== 'discussion')))
      errors.push({ pointer, code: 'unsupported' });
    else if (key === 'reviewQuery' && (kind !== 'subject' || target.view !== 'reviews'))
      errors.push({ pointer, code: 'unsupported' });
    else if (!Object.hasOwn(targets[kind].properties, key)) errors.push({ pointer, code: 'unknown_field' });
  }
  if (errors.length) reject(errors);
  if (Object.hasOwn(input, 'languages')) validateHitOptions({ languages: input.languages });
  if (!validator.Check(input)) {
    const selected = Compile(targets[kind]);
    for (const issue of selected.Errors(target)) {
      if (issue.instancePath.startsWith('/reviewQuery')) {
        if (!errors.some(({ pointer }) => pointer === '/target/reviewQuery'))
          errors.push({ pointer: '/target/reviewQuery', code: 'invalid_format' });
        continue;
      }
      const field = issue.instancePath.slice(1);
      errors.push({
        pointer: '/target' + issue.instancePath,
        code: field !== 'sort' && typeof target[field] !== 'string' ? 'invalid_type' : 'invalid_format',
      });
    }
    if (errors.length) reject(errors);
    for (const issue of validator.Errors(input)) {
      const pointer = issue.instancePath;
      if (pointer.startsWith('/overviewAddress')) reject([{ pointer: '/overviewAddress', code: 'invalid_format' }]);
      if (issue.keyword === 'additionalProperties') {
        for (const key of issue.params.additionalProperties)
          errors.push({ pointer: pointer + '/' + segment(key), code: 'unknown_field' });
      } else if (issue.keyword === 'required') {
        for (const key of issue.params.requiredProperties)
          errors.push({
            pointer: pointer + '/' + segment(key),
            code: key === 'node' ? 'invalid_format' : 'invalid_type',
          });
      } else {
        errors.push({
          pointer,
          code: pointer === '/continuation' || pointer === '/continuation/cursor' ? 'invalid_type' : 'invalid_format',
        });
      }
    }
    reject(errors);
  }
  const page: PageRequest = input;
  if ('subject' in page.target && page.target.reviewQuery !== undefined) {
    let query;
    try {
      query = parseSubjectReviewQuery(page.target.reviewQuery);
    } catch {
      reject([{ pointer: '/target/reviewQuery', code: 'invalid_format' }]);
    }
    if (!query) reject([{ pointer: '/target/reviewQuery', code: 'invalid_format' }]);
    return { ...page, target: { ...page.target, reviewQuery: query } };
  }
  return page;
}

function respond(result: PageWireResult, request: Request): Response {
  const headers = new Headers();
  if (result.retryAfter) headers.set('retry-after', result.retryAfter);
  headers.set('content-type', result.status >= 400 ? 'application/problem+json' : 'application/json');
  headers.set('cache-control', 'private, no-store');
  if (result.session !== null) headers.set(SESSION_HEADER, result.session);
  if (result.redirectAccount) {
    const location = new URL(request.url);
    location.pathname = customMethodPath(location.pathname);
    location.searchParams.set(
      'target',
      JSON.stringify({
        account: result.redirectAccount.handle,
        ...(result.redirectAccount.view ? { view: result.redirectAccount.view } : {}),
      }),
    );
    headers.set('location', `${location.pathname}${location.search}`);
  }
  return new Response(JSON.stringify(result.body), { status: result.status, headers });
}

function nativePageRoute<App, const Path extends string, const Draft extends boolean>(
  app: App,
  {
    pool,
    routeKey,
    access,
    tokens,
    clock,
    dispatch,
    bookSearch,
    deadlineNow,
  }: {
    pool: Pool;
    routeKey: Uint8Array;
    access?: Access | AccessFactory;
    tokens: KeyRing;
    clock: () => Date;
    dispatch: (request: Request) => Promise<Response>;
    bookSearch?: { service: Pick<SearchServiceContract, 'search'>; includeEligibility: boolean };
    /** Real wall time for the page authority's request deadlines, supplied by composition. */
    deadlineNow: () => number;
  },
  path: Path,
  draftPreview: Draft,
) {
  // A direct Access override without prepare owns its full decision and cannot evaluate domain floors.
  const includeEligibility = !access || typeof access === 'function' || typeof access.prepare === 'function';
  const ok = (draftPreview ? draftResponse() : pageResponse()) as Draft extends true
    ? ReturnType<typeof draftResponse>
    : ReturnType<typeof pageResponse>;
  const routed = (app as ReturnType<typeof createApp>).post(
    path,
    {
      // A 308 preserves the body. Validate the effective target only after applying the Location override.
      body: t.Unsafe<Draft extends true ? PreviewRequest : PageRequest>({}),
      query: t.Object({ target: t.Optional(t.String()) }),
      response: {
        200: withHeaders(ok, { 'cache-control': t.String() }),
        202: withHeaders(t.Object({ preparing: t.Literal(true) }, closed), { 'retry-after': t.String() }),
        308: withHeaders(pageRedirect, { location: t.String() }),
        400: problemSchema('invalid_request'),
        401: unauthorized(),
        403: problemSchema('forbidden'),
        404: problemSchema('not_found'),
        503: problemSchema('presentation_not_ready', 'dependency_unavailable', 'overloaded', 'deadline_exceeded'),
      },
      detail: {
        operationId: draftPreview ? 'pages.preview_draft' : 'pages.read',
        summary: draftPreview
          ? 'Preview a draft profile as an anonymous reader'
          : 'Resolve a Subject, route or account page',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: (draftPreview
                ? pageSchemas().previewRequest
                : pageSchemas().pageRequest) as unknown as OpenAPIV3.SchemaObject,
            },
          },
        },
        'x-read-only': true,
        'x-exposure': 'public',
        'x-action': draftPreview ? 'presentation:publish' : 'presentation:read',
        security: draftPreview ? [{ bearerAuth: [] }] : [{ bearerAuth: [] }, {}],
      },
    },
    async ({
      body: envelope,
      request: callerRequest,
      authorize,
      admission,
      job,
      actor: caller,
      session: requestSession,
      set,
    }) => {
      set.headers['cache-control'] = 'private, no-store';
      // Preview authorization belongs to the caller; execution belongs to an anonymous reader.
      // No caller credentials, session token or prepared capability reaches a native source.
      const headers = new Headers(callerRequest.headers);
      if (draftPreview) {
        headers.delete('authorization');
        headers.delete('cookie');
        headers.delete(SESSION_HEADER);
      }
      const request = new Request(callerRequest.url, { headers, signal: callerRequest.signal });
      const actor = draftPreview ? ({ kind: 'anonymous' } as const) : caller;
      const previewComponents: SessionComponent[] = [];
      let captured: ReturnType<typeof profileSnapshot> | undefined;
      let body: unknown = envelope;
      if (draftPreview) {
        if (caller.kind !== 'account') throw new ProblemError('forbidden');
        if (!isRecord(envelope)) reject([{ pointer: '', code: 'invalid_type' }]);
        const { profile, ...page } = envelope as Record<string, unknown>;
        body = page;
        try {
          // Detach before the first await, using exactly the publication validator and byte cap.
          captured = profileSnapshot(profile);
        } catch (error) {
          if (!(error instanceof ProfileInputError)) throw error;
          reject(
            error.violations.map(({ pointer, code }) => ({
              pointer: `/profile${pointer}`,
              code: code === 'limit' ? 'out_of_range' : 'invalid_format',
            })),
          );
        }
      }

      // A 308 preserves the POST body; its Location supplies the replacement page target.
      const encodedTarget = new URL(request.url).searchParams.get('target');
      let redirectedTarget: unknown;
      if (encodedTarget !== null) {
        try {
          redirectedTarget = JSON.parse(encodedTarget);
        } catch {
          reject([{ pointer: '/target', code: 'invalid_format' }]);
        }
      }
      const { target, languages, continuation, stream, overviewAddress } = readPageInput(
        encodedTarget === null ? body : { ...(isRecord(body) ? body : {}), target: redirectedTarget },
      );
      if (stream && (!('view' in target) || !target.view || target.view === 'overview'))
        reject([{ pointer: '/stream', code: 'unsupported' }]);
      if (stream && continuation && stream !== continuation.node)
        reject([{ pointer: '/stream', code: 'invalid_format' }]);

      if (
        overviewAddress &&
        (draftPreview ||
          caller.kind !== 'anonymous' ||
          !('subject' in target) ||
          target.realm ||
          target.board ||
          (target.view !== undefined && target.view !== 'overview') ||
          continuation ||
          stream ||
          encodedTarget !== null)
      )
        reject([{ pointer: '/overviewAddress', code: 'unsupported' }]);

      const pageFloor = !draftPreview && includeEligibility ? globalReadEligibility('presentation:read') : undefined;
      const searchFloor =
        bookSearch?.includeEligibility && !draftPreview ? globalReadEligibility('subject:read') : undefined;
      if (pageFloor && searchFloor)
        pairGlobalReadPreparation(actor, { pool, deadline: job.deadline }, pageFloor, searchFloor);
      const check = await authorize({
        ...resource(),
        ...(pageFloor ? { eligibility: pageFloor } : {}),
      });
      const pageAccess: Access =
        typeof access === 'function'
          ? access({ actions: actionCatalogue(routed) })
          : (access ?? createAccess({ actions: actionCatalogue(routed) }));
      const publication = bookSearch && !draftPreview ? createBookPagePublication(pool, job.deadline) : undefined;
      const result = await presentationApplication().readConfiguredPage({
        execution: {
          pool,
          routeKey,
          access: pageAccess,
          tokens,
          clock,
          deadlineNow,
          dispatch,
          ...(bookSearch && publication
            ? {
                bookCatalogue: {
                  readRelease: publication.readRelease,
                  open: (active, signal) =>
                    openBookCatalogue({
                      pool,
                      routeKey,
                      access: pageAccess,
                      actor,
                      admission,
                      job: { ...job, signal },
                      clock,
                      search: bookSearch.service,
                      active,
                      eligibility: searchFloor,
                      bookPage: publication.page,
                    }),
                },
              }
            : {}),
          actor,
          deadline: job.deadline,
          request,
          run: (work) => admission.run('normal', job, work),
          record: (component) => {
            if (draftPreview) previewComponents.push(component);
            else requestSession.record(component);
          },
          sessionComponents: () => (draftPreview ? previewComponents : requestSession.components),
          admit: (client) => check(client),
          draftPreview,
          includeEligibility,
          ...(captured ? { capturedProfile: captured, draftReaders: [caller, actor] } : {}),
        },
        target,
        ...(overviewAddress ? { overviewAddress } : {}),
        ...(languages === undefined ? {} : { languages }),
        ...(continuation ? { continuation } : {}),
        ...(stream ? { stream } : {}),
      });
      return respond(result, request);
    },
  );
  return routed as typeof routed & App;
}

/** Two transports select a profile; both use the same native target resolver, planner and executor. */
export function pageRoutes<App>(app: App, dependencies: Parameters<typeof nativePageRoute>[1]) {
  return nativePageRoute(
    nativePageRoute(app, dependencies, customMethod('/v1/pages', 'read'), false),
    dependencies,
    customMethod('/v1/pages', 'previewDraft'),
    true,
  );
}
