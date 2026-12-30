import type { PoolClient } from 'pg';
import { MESSAGING_MEMBER_LIMIT } from './contract.ts';
import roster from './presence.sql';

/** Private channels are addressed by membership tenure. Rejoining a group
 * cannot bring back a previous member's typing activity. */
export async function activeTypingRoster(
  client: Pick<PoolClient, 'query'>,
  accountId: string,
  conversationId: string,
  membershipId: string,
) {
  const rows = await roster.run(client, {
    account_id: accountId,
    conversation_id: conversationId,
    membership_id: membershipId,
    take: MESSAGING_MEMBER_LIMIT + 1,
  });
  if (
    rows.length > MESSAGING_MEMBER_LIMIT ||
    !rows.some((row) => row.accountId === accountId && row.membershipId === membershipId)
  )
    return null;
  return rows.filter((row) => row.accountId !== accountId);
}
