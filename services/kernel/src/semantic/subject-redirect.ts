import type { PoolClient } from 'pg';
import { routeOf } from '../route/route.ts';
import readRedirect from './read-redirect.sql';

type RedirectClient = Pick<PoolClient, 'query'>;

/** Read the latest redirect at the original Subject key. A cleared head has no target. */
export function readSubjectRedirectHead(client: RedirectClient, input: Parameters<typeof readRedirect.run>[1]) {
  return readRedirect.run(client, input);
}

export async function redirectOf(client: RedirectClient, id: string): Promise<string | null> {
  const row = await readSubjectRedirectHead(client, { route: routeOf(id)!, subject_id: id });
  return row?.target ?? null;
}
