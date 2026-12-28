import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../access/bootstrap-governance.ts';
import { lockNativeEconomyAdmission } from '../access/index.ts';
import {
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import type { InferencePage } from '../economy/inference.ts';
import type { EconomyInferenceReviewPort } from '../economy/inference-review-routes.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor } from '../request/access.ts';
import { partitionOf } from '../route/route.ts';
import { createNativeEconomyDatabase } from './economy.ts';
import { listInferenceReviews, reconcileInference } from './economy-inference.ts';

const action = 'inference:reconcile';

export function createNativeEconomyInferenceReview(
  pool: Pool,
  { bookId, node }: Readonly<{ bookId: string; node: string }>,
): EconomyInferenceReviewPort {
  if (!isEconomyBookId(bookId) || !node.trim() || node.length > 255)
    throw new TypeError('Invalid inference review owner binding');

  async function admit(tx: CommandTransaction, actor: AccountActor) {
    if (!actor.scopes.includes(action)) throw new ProblemError('forbidden');
    const admission = await lockNativeEconomyAdmission(tx, { accountId: actor.accountId, node });
    if (admission === 'unavailable') throw new ProblemError('dependency_unavailable');
    if (admission !== 'allowed') throw new ProblemError('platform_closed');
  }

  return {
    async list({ actor, check, deadline, ...page }) {
      const database = createNativeEconomyDatabase(pool, deadline);
      const result = await database.transaction<InferencePage>(async (tx) => {
        await admit(tx, actor);
        if (!(await check(tx))) throw new ProblemError('forbidden');
        return { kind: 'ok', value: await listInferenceReviews(tx, { bookId, ...page }) };
      });
      if (result.kind !== 'ok') throw new ProblemError('dependency_unavailable');
      return result.value;
    },

    async reconcile({ actor, authorization: parent, deadline, quoteId, evidenceId, outcome, key }) {
      if (
        parent.action !== action ||
        parent.resource.route !== PLATFORM_RESOURCE.route ||
        parent.resource.id !== PLATFORM_RESOURCE.id
      )
        throw new ProblemError('forbidden');
      const authorization: CommandAuthorization = {
        ...parent,
        async authorize(tx, attempt, evidence) {
          await admit(tx, actor);
          if ((await parent.authorize(tx, attempt, evidence)) !== 'execute') throw parent.denied();
          return 'execute';
        },
      };
      const identity = principalCommandIdentity(actor);
      const kind = 'economy.inference.reconcile';
      const usage = outcome.kind === 'verified' ? [outcome.inputTokens, outcome.outputTokens] : null;
      const digest = createHash('sha256')
        .update(JSON.stringify([identity, kind, bookId, node, quoteId, evidenceId, outcome.kind, usage]))
        .digest();
      return runCommand(
        pool,
        {
          ...identity,
          partition: partitionOf(PLATFORM_RESOURCE.route),
          deadline,
          authorization,
          receipt: { kind, key, digest },
        },
        async (tx) => {
          const value = await reconcileInference(tx, {
            bookId,
            operatorId: actor.accountId,
            quoteId,
            evidenceId,
            outcome,
          });
          return { value, events: [{ type: 'com.rezics.economy.inference.reconciled.v1', data: {} }] };
        },
      );
    },
  };
}
