import type { Pool, PoolClient } from 'pg';
import { newId, routeOf } from '../../../src/route/route.ts';

type Change = 'public' | 'protected' | 'remove' | 'cycle';

async function applyChange(client: PoolClient, route: number, id: string, change: Change, at: string) {
  if (change === 'remove')
    return client.query(
      `UPDATE community.realm
       SET state='removed', removed_at=$3::timestamptz, remover_role='owner',
           lifecycle_version=lifecycle_version+1
       WHERE route=$1 AND realm_id=$2 AND state='active'`,
      [route, id, at],
    );
  // A completed removal and restoration leave the same visible state and revision.
  if (change === 'cycle')
    return client.query(
      `UPDATE community.realm SET lifecycle_version=lifecycle_version+2
       WHERE route=$1 AND realm_id=$2 AND state='active'`,
      [route, id],
    );
  // Preserve the exact head's metadata. The revision insert chooses the native
  // default discoverability and join policy for the new visibility.
  const revision = newId(route);
  await client.query(
    `INSERT INTO community.realm_revision
       (route,realm_id,revision_id,predecessor,title,summary,visibility,context_id,created_at,author,
        address,votes,presentation,reading_schedule,app_ids,public_description)
     SELECT h.route,h.realm_id,$3,h.head_revision_id,r.title,r.summary,$4,r.context_id,$5::timestamptz,h.creator,
            r.address,r.votes,r.presentation,r.reading_schedule,r.app_ids,r.public_description
     FROM community.realm h JOIN community.realm_revision r
       ON (r.route,r.realm_id,r.revision_id)=(h.route,h.realm_id,h.head_revision_id)
     WHERE h.route=$1 AND h.realm_id=$2 AND h.state='active'`,
    [route, id, revision, change, at],
  );
  return client.query(
    `UPDATE community.realm h
     SET head_revision_id=r.revision_id,visibility=r.visibility,
         discoverability=r.discoverability,join_policy=r.join_policy
     FROM community.realm_revision r
     WHERE h.route=$1 AND h.realm_id=$2 AND r.revision_id=$3
       AND (r.route,r.realm_id,r.predecessor)=(h.route,h.realm_id,h.head_revision_id)`,
    [route, id, revision],
  );
}

/** Simulate a concurrent committed Realm change in a reader fixture. */
export async function changeRealmFixture(pool: Pool, id: string, change: Change, at = new Date().toISOString()) {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Invalid fixture Realm ID');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('rezics.discovery_transaction_id', $1, true)", [newId(route)]);
    const result = await applyChange(client, route, id, change, at);
    if (result.rowCount !== 1) throw new Error('Expected one current fixture Realm');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
