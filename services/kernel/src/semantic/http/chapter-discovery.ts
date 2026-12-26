import {
  ChapterFacetPageSchema,
  ChapterFacetQuerySchema,
  ChapterPreparingSchema,
  ChapterQuerySchema,
  ChapterSearchPageSchema,
} from '@rezics/composition/chapter-discovery';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { requireLiveJob, type JobContext, type Admission } from '../../http/admission.ts';
import { customMethod } from '../../http/custom-method.ts';
import { ProblemError, problemSchema } from '../../http/problem.ts';
import { requiresNativeAdmission } from '../../http/request.ts';
import type { Access, Actor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import type { SessionComponent } from '../../tokens/session.ts';
import { chapterFacets, searchChapters } from '../chapter-discovery.ts';
import type { DiscoveryReader, DiscoveryQuery } from '../chapter-discovery-source.ts';
import {
  SubjectNotFoundError,
  SubjectProjectionPreparingError,
  SubjectRedirectError,
} from '../contract/subject-errors.ts';
import { effectiveRelease } from '../definition-release-read.ts';
import { PageCursorError } from '../page.ts';
import { readStatementAs } from '../statement-disclosure.ts';
import type { subjectRoutes } from './subjects.ts';

type Dependencies = { pool: Pool; routeKey: Uint8Array; access: () => Access; tokens: KeyRing; clock: () => Date };
type Request<Q> = {
  params: { id: string };
  body: Q;
  admission: Admission;
  actor: Actor;
  job: JobContext;
  session: { components: readonly SessionComponent[]; record(component: SessionComponent): void };
};

export function chapterDiscoveryRoutes(app: ReturnType<typeof subjectRoutes>, dependencies: Dependencies) {
  const path = '/v1/subjects/:id/chapters';
  const params = t.Object({ id: t.String({ format: 'uuid' }) });
  const responses = {
    202: ChapterPreparingSchema,
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden'),
    404: problemSchema('not_found'),
    422: problemSchema('unsupported_query'),
    503: problemSchema(
      'semantic_not_ready',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
      'dependency_unavailable',
    ),
  };
  const detail = (operationId: string) => ({
    operationId,
    [requiresNativeAdmission]: true,
    'x-exposure': 'public',
    'x-action': 'subject:read',
    'x-private-response': true,
    security: [{ bearerAuth: [] }, {}],
  });
  async function run<Q extends DiscoveryQuery, Result>(
    { params, body, admission, actor, job, session }: Request<Q>,
    read: (reader: DiscoveryReader & { query: Q }) => Promise<Result>,
  ) {
    if (routeOf(params.id) === null) throw new ProblemError('not_found');
    if (routeOf(body.context) === null) throw new ProblemError('invalid_request');
    const { pool, routeKey, tokens, clock } = dependencies;
    const access = dependencies.access();
    try {
      const result = await admission.run('normal', job, async () => {
        const active = await effectiveRelease(pool, body.context, false, job.deadline);
        if (!active) throw new ProblemError('semantic_not_ready');
        return readStatementAs(pool, access, actor, job.deadline, () =>
          read({
            pool,
            routeKey,
            tokens,
            clock,
            actor,
            access,
            deadline: job.deadline,
            subject: params.id,
            query: body,
            release: active.release,
            releasePin: active.digest,
            seen: [...session.components],
            record: (component) => session.record(component),
          }),
        );
      });
      requireLiveJob(job);
      return result;
    } catch (error) {
      if (error instanceof SubjectProjectionPreparingError) throw new ProblemError('semantic_not_ready');
      if (error instanceof SubjectNotFoundError || error instanceof SubjectRedirectError)
        throw new ProblemError('not_found');
      if (error instanceof PageCursorError) throw new ProblemError('invalid_request');
      throw error;
    }
  }
  return app
    .post(
      customMethod(path, 'search'),
      {
        params,
        body: ChapterQuerySchema,
        response: { 200: ChapterSearchPageSchema, ...responses },
        detail: detail('subject.search_chapters'),
      },
      async (context) => {
        context.set.headers['cache-control'] = 'private, no-store';
        const result = await run(context, searchChapters);
        if ('preparing' in result) context.set.status = 202;
        return result;
      },
    )
    .post(
      customMethod(path, 'facets'),
      {
        params,
        body: ChapterFacetQuerySchema,
        response: { 200: ChapterFacetPageSchema, ...responses },
        detail: detail('subject.chapter_facets'),
      },
      async (context) => {
        context.set.headers['cache-control'] = 'private, no-store';
        const result = await run(context, chapterFacets);
        if ('preparing' in result) context.set.status = 202;
        return result;
      },
    );
}
