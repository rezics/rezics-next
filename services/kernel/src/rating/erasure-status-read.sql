WITH input AS (
  SELECT :route::integer AS route, :voter_id::uuid AS voter_id
), terminal AS (
  SELECT erasure.had_votes,
         erasure.role_partition=4096 AND erasure.role_generation=domain.generation AS certified
  FROM rating.voter_state AS voter
  JOIN rating.erasure_page AS erasure
    ON erasure.route = voter.route
    AND erasure.voter_id = voter.voter_id
    AND erasure.page_id = voter.transition_id
    AND erasure.terminal
  JOIN core.history_family_domain domain ON domain.singleton
  JOIN rating.classification_ballot_actor actor ON actor.route=voter.route AND actor.actor_id=voter.voter_id
    AND actor.tombstoned AND actor.source_epoch>0 AND actor.source_position>0 AND NOT actor.eligible AND NOT actor.cleanup_pending
  JOIN access.erasure e ON e.route=voter.route AND e.account_id=voter.voter_id AND e.version=1
  JOIN access.account a ON a.route=voter.route AND a.account_id=voter.voter_id
    AND a.authn_fenced AND a.state='deleted'
  CROSS JOIN input
  WHERE voter.route = input.route
    AND voter.voter_id = input.voter_id
    AND voter.state = 'ineligible'
    AND NOT EXISTS (SELECT FROM rating.erasure_dispatch d WHERE d.route=voter.route AND d.voter_id=voter.voter_id)
)
SELECT
  EXISTS (SELECT 1 FROM terminal WHERE certified)
  AND NOT EXISTS (
    SELECT FROM rating.classification_ballot WHERE route=input.route AND actor_id=input.voter_id
  )
  AND NOT EXISTS (
    SELECT FROM rating.identity_work_frame WHERE route=input.route AND voter_id=input.voter_id
  )
  AND NOT EXISTS (
    SELECT FROM rating.identity_repair_receipt WHERE route=input.route AND voter_id=input.voter_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM rating.vote
    WHERE route = input.route AND voter_id = input.voter_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM rating.question WHERE personal AND owner_id = input.voter_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM rating.voter_realm
    WHERE route = input.route AND voter_id = input.voter_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM rating.erasure_page
    WHERE route = input.route AND voter_id = input.voter_id AND NOT terminal
  ) AS done,
  COALESCE((SELECT had_votes FROM terminal LIMIT 1), false) AS "hadVotes"
FROM input;
