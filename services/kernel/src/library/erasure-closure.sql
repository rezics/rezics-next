-- Neither the end of an owner page nor discovery alone proves disposal. Unknown legacy
-- owners block their possible route. Deidentified technical rows carry an explicit disposition.
WITH input AS NOT MATERIALIZED (
  SELECT :account_id::uuid AS id, :route::integer AS route
)
SELECT obligations.gap FROM input CROSS JOIN LATERAL (VALUES
  ('unknown_collection_history', EXISTS (SELECT FROM library.collection_listing_history
    WHERE route=input.route AND curator_account_id IS NULL AND NOT disposed)),
  ('unknown_source_fence', EXISTS (SELECT FROM library.native_source_fence
    WHERE route=input.route AND kind='collection' AND account_id IS NULL AND NOT disposed)),
  ('follow_count_fence', NOT EXISTS (SELECT FROM library.follow_count_terminal_source
    WHERE partition_no=(input.route >> 4) AND account_id=input.id AND local_complete FOR SHARE)),
  ('late_item', EXISTS (SELECT FROM access.erasure_late_item WHERE route=input.route AND account_id=input.id
    AND participant='library' AND resolved_at IS NULL)),
  ('live_copy_discovery', NOT EXISTS (SELECT FROM access.erasure_progress WHERE route=input.route
    AND account_id=input.id AND store='live_copy_inventory' AND role='account_id' AND state='discovered' FOR SHARE)),
  ('live_copy_inventory', EXISTS (SELECT FROM access.live_copy_inventory WHERE account_id=input.id))
) AS obligations(gap,pending) WHERE obligations.pending;
