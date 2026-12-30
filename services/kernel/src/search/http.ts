import type { Pool } from 'pg';
import type { Static } from 'typebox';
import { status, t } from 'elysia';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { createKnowledgeDiscoverySource } from './native-bindings.ts';
import { createKnowledgeDiscovery } from './knowledge-discovery.ts';
import { createKnowledgeDiscoveryStore } from './knowledge-discovery-native.ts';
import { searchHttpExecute, searchHttpPrincipal } from './http/search.ts';
import type { SearchRouteTransport } from './http/routes.ts';
import {
  KnowledgeDiscoveryId,
  KnowledgeDiscoveryQuerySchema,
  KnowledgeDiscoveryPageSchema,
  KnowledgeDiscoveryPreparingSchema,
} from './http/discovery/knowledge.ts';

/** Mounted by the ordinary Search route builder, so OpenAPI and KernelClient see the real operation. */
export function knowledgeDiscoveryRoutes<App>(
  app: App,
  options: {
    pool: Pool;
    tokens?: KeyRing;
    access: () => Access | undefined;
    now: () => number;
  },
) {
  const store = createKnowledgeDiscoveryStore(options.pool);
  const routed = (app as SearchRouteTransport).get(
    '/v1/subjects/:id/knowledgeDocuments',
    {
      params: t.Object({ id: KnowledgeDiscoveryId }, { additionalProperties: false }),
      query: KnowledgeDiscoveryQuerySchema(),
      response: {
        200: KnowledgeDiscoveryPageSchema(),
        202: KnowledgeDiscoveryPreparingSchema(),
        400: problemSchema('invalid_request'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden'),
        404: problemSchema('not_found'),
        409: problemSchema('search_restart_required'),
        503: problemSchema('semantic_not_ready', 'index_not_ready', 'overloaded', 'deadline_exceeded'),
      },
      detail: {
        operationId: 'knowledge_document.discover',
        description:
          'List current public Knowledge publications on one publicly readable Subject in publication order. Continue with next, including on 202. Retry a lost response with the same cursor. Restart on 409. No total is exposed.',
        'x-exposure': 'public',
        'x-action': 'subject:read',
        security: [{ bearerAuth: [] }, {}],
      },
    },
    async ({ params, query, authorize, admission, job, actor, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      const route = routeOf(params.id)!;
      return admission.run('normal', job, async (permit) => {
        const check = await authorize(
          {
            route,
            id: params.id,
            eligibility: subjectReadEligibility({ route, id: params.id }),
          },
          permit,
        );
        if (!(await withBoundedReadConnection(options.pool, job.deadline, (client) => check(client))))
          throw new ProblemError('not_found');
        const access = options.access();
        if (!access || !options.tokens || !createKnowledgeDiscoverySource)
          throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
        const source = createKnowledgeDiscoverySource({ pool: options.pool, access });
        const discover = createKnowledgeDiscovery({ store, source, tokens: options.tokens, now: options.now });
        return searchHttpExecute(query, async () => {
          const page = await discover(params.id, searchHttpPrincipal(actor), query, { deadline: job.deadline });
          if (page.state === 'unavailable')
            throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
          if (page.state === 'preparing') return status(202, page);
          const response: Static<ReturnType<typeof KnowledgeDiscoveryPageSchema>> = {
            state: 'ready',
            documents: Array.from(page.documents),
            next: page.next,
          };
          return status(200, response);
        });
      });
    },
  );
  return routed as typeof routed & App;
}
