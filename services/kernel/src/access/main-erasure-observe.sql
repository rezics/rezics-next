-- unbound: account root already locked. At most nine owner keys, one late item,
-- the first global open locator and the original frontier (at most 4096 homes).
WITH owners AS MATERIALIZED (
  SELECT participant, outcome, retained, resolutions
  FROM access.erasure_acknowledgement
  WHERE route = :route::integer AND account_id = :account_id::uuid AND participant = ANY(:participants::text[])
  ORDER BY participant FOR SHARE
), cut AS MATERIALIZED (
  SELECT workflow_until, frontier, d.revision
  FROM access.erasure e JOIN access.main_erasure_dispatch d USING (route,account_id)
  WHERE e.route = :route::integer AND e.account_id = :account_id::uuid AND workflow_until IS NOT NULL
    AND frontier IS NOT NULL AND jsonb_array_length(frontier) <= 4096
  FOR SHARE OF d
), late AS MATERIALIZED (
  SELECT EXISTS (SELECT 1 FROM access.erasure_late_item
                 WHERE route = :route::integer AND account_id = :account_id::uuid AND resolved_at IS NULL) AS pending
)
SELECT cut.revision::text AS revision, late.pending AS "lateItems",
       (SELECT jsonb_object_agg(participant, jsonb_build_object(
         'outcome',outcome,'retained',retained,'resolutions',resolutions)) FROM owners) AS outcomes
FROM cut CROSS JOIN late
WHERE (SELECT count(*) FROM owners) = cardinality(:participants::text[])
  -- Invalidate an earlier delivery immediately, even while the locator for
  -- the new copy is still open. A positive observation requires the full cut.
  AND (late.pending OR (
    NOT COALESCE((
      SELECT min(opened_at) FROM access.erasure_locator_work WHERE state <> 'done' AND state <> 'resolved'
    ) <= cut.workflow_until, false)
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(cut.frontier) AS head
      WHERE NOT EXISTS (
        SELECT 1 FROM core.consumer_checkpoint c
        WHERE c.partition_no = (head->>'partition')::integer AND c.consumer = 'effects'
          AND c.position >= (head->>'position')::bigint
      )
    )
  ))
LIMIT 1;
