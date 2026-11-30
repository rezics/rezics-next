import type { PoolClient } from 'pg';
import link from './footprint-progress-link.sql';

export async function canLinkFootprintProgress(
  client: Pick<PoolClient, 'query'>,
  input: { route: number; accountId: string; sessionId: string; targetId: string },
) {
  return Boolean(
    await link.run(client, {
      route: input.route,
      account_id: input.accountId,
      session_id: input.sessionId,
      subject_id: input.targetId,
    }),
  );
}
