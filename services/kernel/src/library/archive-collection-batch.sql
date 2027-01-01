-- The review index bounds this to one frozen selection (at most 1,000 occurrences).
-- Hold the private destination through lease admission. The owner already holds the recovery row.
WITH selected_rows AS MATERIALIZED (
  SELECT add_state, note_state, order_state
  FROM library.collection_archive_recovery_record
  WHERE route=:owner_route::integer AND account_id=:account_id::uuid AND upload_id=:upload_id::uuid
    AND record_kind='occurrence' AND selected AND review_id=:review_id::uuid AND collection_id=:source_id::text
  LIMIT 1001
), progress AS (
  SELECT count(*)::integer AS entries,
    (count(*) FILTER (WHERE add_state='pending')
     + count(*) FILTER (WHERE add_state IN ('pending','applied') AND note_state='pending')
     + count(*) FILTER (WHERE add_state IN ('pending','applied') AND order_state='pending'))::integer AS remaining
  FROM selected_rows
)
SELECT destination.revision, progress.remaining
FROM library.collection destination CROSS JOIN progress
WHERE destination.route=:route::integer AND destination.collection_id=:collection_id::uuid
  AND destination.curator_account_id=:account_id::uuid AND destination.visibility='private'
  AND destination.state='active' AND destination.membership_kind='curated'
  AND progress.entries=:expected::integer
LIMIT 1 FOR SHARE OF destination;
