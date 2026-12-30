-- Preserve generation continuity for public readers. A live writer guard or
-- capture still binds the owner and must block terminal closure.
UPDATE library.native_source_fence AS f SET account_id=NULL, disposed=true
WHERE f.route=:route::integer AND f.kind='collection' AND f.owner_id=:collection_id::uuid
  AND f.account_id=:account_id::uuid AND f.identity_writer_guard IS NULL
  AND EXISTS (SELECT FROM library.collection c WHERE c.route=f.route AND c.collection_id=f.owner_id
    AND c.state='active' AND c.visibility='public' AND c.curator_account_id IS NULL)
  AND NOT EXISTS (SELECT FROM library.native_source_capture WHERE route=f.route AND collection_id=f.owner_id)
  AND NOT EXISTS (SELECT FROM library.identity_scope_plan WHERE route=f.route AND collection_id=f.owner_id)
  AND NOT EXISTS (SELECT FROM library.collection_source_output WHERE route=f.route AND collection_id=f.owner_id
    AND account_id IS NOT NULL);
