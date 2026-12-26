import {
  preflightCommandReceipt,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import type { AccountActor } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { lockKnowledgeRevisionAccounts } from '../access-port.ts';
import { RevisionPreconditionError } from '../commands.ts';
import { accountUpdateAuthorization } from '../knowledge-commands.ts';
import type { KnowledgeCommandContext } from '../knowledge-model.ts';
import type { Sources } from './disclosure.ts';
import { missing } from './model.ts';

export function requireChange(result: { rowCount: number | null }) {
  if (result.rowCount !== 1) throw new RevisionPreconditionError();
}

type Change = {
  prepare(): Promise<void>;
  authorize?(tx: CommandTransaction): Promise<void>;
  write(tx: CommandTransaction, route: number): Promise<void>;
};

// Both operations retain the same receipt namespace and active-account fence on every attempt.
export async function benchmarkChange(
  deps: Sources,
  actor: AccountActor,
  account: string,
  command: { kind: string },
  context: KnowledgeCommandContext,
) {
  const base = await accountUpdateAuthorization(deps, actor, account, context);
  const kind = 'content.benchmark.' + command.kind;
  const identity = {
    ...principalCommandIdentity(actor),
    deadline: context.deadline,
    receipt: { kind, key: context.idempotencyKey, digest: requestDigest(kind, actor, { account, command }) },
  };
  return {
    replay() {
      return preflightCommandReceipt<{ id: string }>(deps.pool, {
        ...identity,
        partition: partitionOf(routeOf(account)!),
        authorization: base,
      });
    },
    commit(owner: string, id: string, change: Change) {
      const route = routeOf(owner) ?? missing();
      const authorization: CommandAuthorization = {
        ...base,
        async prepare(attempt) {
          await change.prepare();
          return base.prepare!(attempt);
        },
        async authorize(tx, attempt, evidence) {
          if ((await lockKnowledgeRevisionAccounts(tx, account, owner, route)) !== 'active') missing();
          await change.authorize?.(tx);
          return base.authorize(tx, attempt, evidence);
        },
      };
      return runCommand<{ id: string }>(
        deps.pool,
        { ...identity, partition: partitionOf(route), authorization },
        async (tx) => {
          await change.write(tx, route);
          return {
            events: [{ type: 'com.rezics.content.benchmark.changed.v1', subject: id, data: {} }],
            value: { id },
          };
        },
      );
    },
  };
}
