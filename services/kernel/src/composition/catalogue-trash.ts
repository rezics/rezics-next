import { GrantDeniedError } from '../access/grant-commands.ts';
import { mintReadTime } from '../command/command.ts';
import { readSemanticLifecycle } from '../semantic/index.ts';
import type { TrashAdapter } from '../command/trash.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem.ts';
import { requestDigest } from '../http/request.ts';
import { createContributionAuthorization } from '../semantic/contribution-authorization.ts';
import {
  contributionAuthorResource,
  ContributionLifecycleConflictError,
  ContributionLifecycleNotFoundError,
  restoreContribution,
} from '../semantic/contribution-lifecycle.ts';
import contextLabel from '../semantic/trash-context-label.sql';
import locator from '../semantic/contribution-lifecycle-read-locator.sql';
import { changeContextLifecycle, ContextLifecycleConflictError } from '../semantic/context-lifecycle.ts';
import { ContextAccessDeniedError, ContextNotFoundError } from '../semantic/context.ts';
import { requireZoneResourceRuntime } from '../zones/resource-application.ts';
import { readZoneHead } from '../zones/resource-store.ts';
import { hasWithholding } from '../zones/takedown.ts';

export const catalogueTrash: readonly TrashAdapter[] = [
  {
    kinds: ['zone', 'context', 'contribution'],
    async preview(tx, item, ctx) {
      const { route, id, kind, parentId, deletionId } = item;
      if (kind === 'zone') {
        const row = await readZoneHead(tx, route, id);
        if (
          row?.ownerId !== ctx.actor.accountId ||
          row.state !== 'deleted' ||
          row.deletionGeneration !== deletionId ||
          hasWithholding(row)
        )
          return null;
        return { title: id, public: row.visibility !== 'private' };
      }
      if (kind === 'contribution' && !parentId) return null;
      const lifecycle = await readSemanticLifecycle(tx, {
        accountId: ctx.actor.accountId,
        nativeT: await mintReadTime(tx, ctx.clock, ctx.pool),
        target:
          kind === 'context'
            ? { kind: 'context', context: id }
            : { kind: 'candidate', subject: parentId!, candidate: id },
      });
      if (lifecycle?.state !== 'deleted' || !lifecycle.owner || lifecycle.held) return null;
      if (kind === 'context') {
        const row = await contextLabel.run(tx, { route, id, episode: deletionId });
        return row ? { title: row.label || id, public: true } : null;
      }
      // A withdrawn assertion is not permission to disclose historical source material.
      return parentId ? { title: id, text: parentId, public: true } : null;
    },
    async restoreNative(item, ctx) {
      const { route, id, kind, parentId, deletionId } = item;
      const { pool, access, actor, idempotencyKey, deadline, clock, routeKey } = ctx;
      try {
        if (kind === 'zone') {
          const row = await withBoundedReadConnection(pool, deadline, (db) => readZoneHead(db, route, id));
          if (
            !row ||
            row.state !== 'deleted' ||
            row.ownerId !== actor.accountId ||
            row.deletionGeneration !== deletionId
          )
            throw new ProblemError('not_found');
          return await requireZoneResourceRuntime(ctx).commands.mutate(
            actor,
            id,
            'restore',
            null,
            row.revision,
            idempotencyKey,
            deadline,
            deletionId,
          );
        }
        if (kind === 'context') {
          const result = await changeContextLifecycle(pool, {
            context: id,
            actor,
            state: 'active',
            idempotencyKey,
            access,
            deadline,
            clock,
            deletionId,
            digest: requestDigest('context:restore', actor, { context: id, deletionId }),
          });
          return result.component;
        }
        if (!parentId) throw new ProblemError('not_found');
        const located = await withBoundedReadConnection(pool, deadline, (db) =>
          locator.run(db, { route, subject_id: parentId, candidate_id: id }),
        );
        if (!located) throw new ProblemError('not_found');
        const authorize = createContributionAuthorization(pool, () => access);
        const authorization = authorize(
          actor,
          'statement:restore',
          contributionAuthorResource(parentId, located.revision),
          deadline,
          true,
        );
        const result = await restoreContribution(pool, {
          subject: parentId,
          candidate: id,
          actor,
          idempotencyKey,
          authorization,
          routeKey,
          deadline,
          clock,
          deletionId,
        });
        return result.component;
      } catch (error) {
        if (error instanceof GrantDeniedError || error instanceof ContextAccessDeniedError)
          throw new ProblemError('forbidden');
        if (error instanceof ContextNotFoundError || error instanceof ContributionLifecycleNotFoundError)
          throw new ProblemError('not_found');
        if (error instanceof ContributionLifecycleConflictError || error instanceof ContextLifecycleConflictError)
          throw new ProblemError('conflict');
        throw error;
      }
    },
  },
];
