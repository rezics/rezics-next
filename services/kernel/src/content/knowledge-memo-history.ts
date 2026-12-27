import type { CommandTransaction } from '../command/command.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS, type COMMAND_HISTORY_KINDS } from '../history/contract/index.ts';

type MemoCommand = Extract<keyof typeof COMMAND_HISTORY_KINDS, `content.knowledge.memo.${string}`>;

/** The command emits one change. Access independently binds the verified principal to this attempt. */
export function declareKnowledgeMemoHistory(tx: CommandTransaction, kind: MemoCommand, ownerId: string, route: number) {
  const accounts = [{ accountId: ownerId, accountRoute: route, roles: ACCOUNT_ROLE_BITS.owner }];
  return declareCommandHistory(tx, kind, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: [{ artifactType: 'outbox-event/v1', accounts }],
  });
}
