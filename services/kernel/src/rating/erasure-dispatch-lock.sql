-- A lease alone cannot authorize the deletion. Reopen the same immutable
-- barrier, owning transition and nonterminal receiver on every source step.
SELECT d.phase,d.population_index AS "populationIndex",d.populations::text[] AS populations,
       d.transition_id AS "transitionId",d.delivery,d.delivery_at::text AS "deliveryAt",
       v.cursor_question_id AS "questionId",v.cursor_target_id AS "targetId"
FROM rating.erasure_dispatch d
JOIN rating.voter_state v USING(route,voter_id,transition_id)
JOIN access.erasure e ON e.route=d.route AND e.account_id=d.voter_id AND e.version=1
JOIN access.account a ON a.route=d.route AND a.account_id=d.voter_id AND a.authn_fenced AND a.state='deleted'
JOIN core.partition h ON h.partition_no=(d.route >> 4) AND h.write_state='active' AND h.moved_to IS NULL
WHERE d.route=:route::integer AND d.voter_id=:voter_id::uuid
  AND d.dispatch_id=:dispatch_id::uuid AND d.turn=:turn::text::bigint
  AND (
    (d.phase IN ('starting','paging') AND v.state='leaving' AND v.purge_votes AND v.populations=d.populations)
    OR (d.phase='finishing' AND v.state='ineligible' AND NOT v.purge_votes AND EXISTS (
      SELECT FROM rating.erasure_page p WHERE p.route=d.route AND p.voter_id=d.voter_id
        AND p.page_id=d.transition_id AND p.terminal FOR SHARE OF p
    ))
  )
  AND (d.delivery IS NULL OR EXISTS (
    SELECT FROM rating.erasure_page p WHERE p.route=d.route AND p.voter_id=d.voter_id
      AND p.page_id=(d.delivery->>'erasurePageId')::uuid AND NOT p.terminal FOR SHARE OF p
  ))
  AND (d.delivery IS NOT NULL OR NOT EXISTS (
    SELECT FROM rating.erasure_page p WHERE p.route=d.route AND p.voter_id=d.voter_id AND NOT p.terminal
  ))
LIMIT 1 FOR UPDATE OF d,v FOR SHARE OF e,a,h;
