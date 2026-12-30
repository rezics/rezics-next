WITH dropped AS (
-- The caller locked this exact formerly-public head and verified receiving disposition.
DELETE FROM library.collection c
WHERE c.route=:route::integer AND c.collection_id=:collection_id::uuid
  AND c.curator_account_id=:account_id::uuid AND c.membership_kind='curated'
  AND NOT (c.state='active' AND c.visibility='public')
  AND NOT EXISTS (SELECT FROM library.collection_member WHERE route=c.route AND collection_id=c.collection_id)
  AND NOT EXISTS (SELECT FROM library.native_source_capture WHERE route=c.route AND collection_id=c.collection_id)
RETURNING true AS removed
)
SELECT * FROM dropped LIMIT 1;
