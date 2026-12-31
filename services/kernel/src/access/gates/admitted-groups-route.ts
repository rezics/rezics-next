import { LIBRARY_OPERATION_MARKERS } from '@rezics/operations/protocol';
import { t } from 'elysia';
import type { Pool } from 'pg';
import type { Access } from '../../request/access.ts';
import { problemSchema } from '../../http/problem.ts';
import type { MountedRoute } from '../../http/request.ts';
import type { createApp } from '../../http/route-metadata.ts';
import { authorizeExposureGroup, exposureClientScope } from './admission.ts';
import { studioFeatureGates } from './catalogue.ts';
import { visibleOperations } from './visibility.ts';

const standaloneOperations = new Set([
  'commerce_sale.list',
  'subject.create',
  'realm.create',
  'provider_review.list',
  'knowledge_document.public_export',
  'game_save.read',
  'game_save.write',
  'content_favorite.list',
  'content_favorite.states',
  'content_favorite.save',
  'content_favorite.update',
  'content_favorite.remove',
]);

/** Capture the complete mounted catalogue on the first request, as the served OpenAPI route does. */
export function admittedGroupsRoutes(
  app: ReturnType<typeof createApp>,
  dependencies: { pool: Pool; clock: () => Date; access: () => Access },
) {
  const scopedLibraryOperations = new Set<string>(LIBRARY_OPERATION_MARKERS);
  let catalogue: readonly MountedRoute[] | undefined;
  return app.get(
    '/v1/platform/exposure',
    {
      response: {
        200: t.Object({ admitted: t.Array(t.String()) }, { additionalProperties: false }),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        503: problemSchema('overloaded', 'deadline_exceeded', 'partition_unavailable', 'transaction_retry_exhausted'),
      },
      detail: {
        operationId: 'exposure.read',
        'x-exposure': 'public',
        'x-action': 'exposure:read',
        security: [{ bearerAuth: [] }, {}],
      },
    },
    async ({ actor, job, request, set }) => {
      set.headers['cache-control'] = 'no-store';
      const group = request.headers.get('x-rezics-studio-feature');
      if (group !== null) {
        const action = studioFeatureGates.get(group);
        if (actor.kind !== 'account' || action === undefined) return { admitted: [] };
        if (group === 'studio_book_import' && !actor.scopes.includes('post:revise')) return { admitted: [] };
        const allowed = await authorizeExposureGroup({
          access: dependencies.access(),
          actor,
          group,
          clientAction: action,
          context: { pool: dependencies.pool, deadline: job.deadline },
          at: dependencies.clock().toISOString(),
        });
        return { admitted: allowed ? [group] : [] };
      }
      catalogue ??= [...app.routes];
      const visible = await visibleOperations({
        viewer: actor,
        pool: dependencies.pool,
        access: dependencies.access(),
        routes: catalogue,
        deadline: job.deadline,
        clock: dependencies.clock,
      });
      const admitted = new Set<string>();
      // Personal controls use exact mounted Account operations. Each target still requires native authorization.
      for (const { operationId, action, exposure, requiredActions, requiredExposures } of visible) {
        for (const token of requiredExposures ?? [exposure]) {
          if (token.startsWith('gate:')) admitted.add(token.slice(5));
        }
        const scopedKnowledgeOperation =
          (operationId.startsWith('knowledge_document.') ||
            operationId.startsWith('knowledge_memo.') ||
            operationId.startsWith('knowledge_table.') ||
            operationId.startsWith('knowledge_notebook.')) &&
          (action === 'account:read' || action === 'account:update');
        const scopedAccountOperation =
          actor.kind === 'account' &&
          (requiredActions ?? [action]).every((scope) => exposureClientScope(actor, undefined, scope, operationId)) &&
          (scopedKnowledgeOperation ||
            exposure === 'gate:realm_discussion_classification' ||
            exposure === 'gate:realm_book_labels' ||
            operationId.startsWith('interactive_post.') ||
            scopedLibraryOperations.has(operationId) ||
            operationId.startsWith('payment_method.'));
        if (
          standaloneOperations.has(operationId) ||
          scopedAccountOperation ||
          exposure === 'gate:knowledge_collaboration'
        )
          admitted.add(operationId);
      }
      return { admitted: [...admitted].sort() };
    },
  );
}
