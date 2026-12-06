import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import post from './realm-of-post.sql';
import thread from './realm-of-thread.sql';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';

/** Follow relationships with a point read on each resource's own route. */
export async function realmOfItem(
  client: AccessClient,
  kind: 'thread' | 'post',
  route: number,
  id: string,
): Promise<string | null | undefined> {
  if (kind === 'post') {
    const parameters = { route, id };
    const { rows } = await client.query<(typeof post)['~reylo']['element']>(
      post.sql,
      post.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    const found = rows[0];
    if (!found) return undefined;
    id = found.thread_id;
    const threadRoute = routeOf(id);
    if (threadRoute !== route) return undefined;
    route = threadRoute;
  }

  const parameters = { route, id };
  const { rows } = await client.query<(typeof thread)['~reylo']['element']>(
    thread.sql,
    thread.params.map((name) => parameters[name as keyof typeof parameters]),
  );
  const found = rows[0];
  if (!found) return undefined;
  const placeId = found.publication_place_id;
  if (!placeId || routeOf(placeId) === null) return undefined;
  return placeId === GLOBAL_CONTEXT ? null : placeId;
}
