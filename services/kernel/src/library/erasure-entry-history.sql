-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_entry_state_change AS MATERIALIZED (
  SELECT route, account_id, subject_id, incarnation_id, revision FROM library.entry_state_change
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 50 FOR UPDATE
),
removed_entry_state_change AS (
  DELETE FROM library.entry_state_change v USING page_entry_state_change p
  WHERE (v.route, v.account_id, v.subject_id, v.incarnation_id, v.revision)=(p.route, p.account_id, p.subject_id, p.incarnation_id, p.revision)
  RETURNING true AS removed
),
page_entry_source_observation AS MATERIALIZED (
  SELECT route, account_id, subject_id, provider, record_id FROM library.entry_source_observation
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 50 FOR UPDATE
),
removed_entry_source_observation AS (
  DELETE FROM library.entry_source_observation v USING page_entry_source_observation p
  WHERE (v.route, v.account_id, v.subject_id, v.provider, v.record_id)=(p.route, p.account_id, p.subject_id, p.provider, p.record_id)
  RETURNING true AS removed
)
SELECT removed FROM removed_entry_state_change
UNION ALL SELECT removed FROM removed_entry_source_observation;
