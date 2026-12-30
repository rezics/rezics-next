-- A curated contribution can outlive its curator only after the real listing
-- destinations are withdrawn. The caller retains the Collection head lock.
SELECT c.visibility='public' AND c.state='active' AS retain
FROM library.collection c
WHERE c.route=:route::integer AND c.collection_id=:collection_id::uuid
  AND c.curator_account_id=:account_id::uuid AND c.membership_kind='curated'
  AND (c.listing_ever_public OR c.visibility='public')
  AND EXISTS (SELECT FROM access.erasure_progress WHERE route=c.route AND account_id=c.curator_account_id
    AND store='live_copy_inventory' AND role='account_id' AND state='discovered' FOR SHARE)
  AND NOT EXISTS (SELECT FROM access.live_copy_inventory WHERE account_id=c.curator_account_id)
  AND NOT EXISTS (SELECT FROM access.erasure_late_item WHERE route=c.route AND account_id=c.curator_account_id
    AND participant='library' AND resolved_at IS NULL)
  AND NOT EXISTS (SELECT FROM library.native_source_capture WHERE route=c.route AND collection_id=c.collection_id)
  AND NOT EXISTS (SELECT FROM library.identity_scope_plan WHERE route=c.route AND collection_id=c.collection_id)
  AND NOT EXISTS (SELECT FROM library.collection_source_output WHERE route=c.route AND collection_id=c.collection_id)
  AND NOT EXISTS (SELECT FROM library.native_public_output_hold WHERE route=c.route AND collection_id=c.collection_id
    AND consumed_by IS NULL)
  AND NOT EXISTS (SELECT FROM library.native_source_fence WHERE route=c.route AND kind='collection'
    AND owner_id=c.collection_id AND (identity_writer_guard IS NOT NULL OR account_id IS DISTINCT FROM c.curator_account_id))
  AND NOT EXISTS (SELECT FROM library.collection_listing_history WHERE route=c.route AND collection_id=c.collection_id
    AND curator_account_id IS DISTINCT FROM c.curator_account_id)
LIMIT 1 FOR UPDATE;
