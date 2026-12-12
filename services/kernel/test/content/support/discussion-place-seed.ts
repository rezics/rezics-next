import type { PoolClient } from 'pg';
import { newId } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';

/** Fixed-route SQL populations need one distinct Realm per discussion policy. */
export async function seedDiscussionPlaces(
  client: Pick<PoolClient, 'query'>,
  route: number,
  creator: string,
  policyIds: string[],
  visibility: 'public' | 'protected' = 'public',
) {
  const realmIds = policyIds.map(() => newId(route));
  const heads = policyIds.map(() => newId(route));
  await client.query(
    `WITH places AS (
       SELECT * FROM unnest($2::uuid[], $3::uuid[], $4::uuid[]) AS p(realm_id, head_id, policy_id)
     ), realms AS (
       INSERT INTO community.realm(route,realm_id,state,visibility,context_id,head_revision_id,created_at,creator)
       SELECT $1,realm_id,'active',$5,$6,head_id,transaction_timestamp(),$7 FROM places
       RETURNING route,realm_id,head_revision_id,visibility,context_id,created_at,creator
     ), revisions AS (
       INSERT INTO community.realm_revision(route,realm_id,revision_id,title,summary,visibility,context_id,created_at,author)
       SELECT route,realm_id,head_revision_id,'Discussion Realm','',visibility,context_id,created_at,creator FROM realms
     )
     INSERT INTO content.publication_policy(route,board_id,realm_id,title,visibility,security_revision,recorded_transaction_id)
     SELECT r.route,p.policy_id,r.realm_id,'Discussion','published',1,p.policy_id
     FROM realms r JOIN places p USING (realm_id)`,
    [route, realmIds, heads, policyIds, visibility, GLOBAL_CONTEXT, creator],
  );
  return realmIds;
}
