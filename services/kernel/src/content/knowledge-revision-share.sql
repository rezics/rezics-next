-- Matching the immutable basis title avoids a lock upgrade when invalidating title cursors.
-- A fresh write still compares the expected head under the document lock.
SELECT n.notebook_id
FROM content.knowledge_notebook n
JOIN content.knowledge_document d ON d.route=n.route AND d.notebook_id=n.notebook_id
JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
WHERE n.route=:route AND n.notebook_id=:notebook_id AND n.owner_account_id=:owner_account_id
  AND NOT n.account_erased AND NOT d.account_erased AND d.document_id=:document_id
  AND r.revision_id=:expected_head_revision_id AND r.title COLLATE "C"=:title::text
LIMIT 1 FOR SHARE OF n;
