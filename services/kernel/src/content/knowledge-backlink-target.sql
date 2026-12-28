SELECT r.revision_id,r.body_sha256,r.block_ids
FROM content.knowledge_document d
JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id
  AND r.revision_id=COALESCE(:revision_id::nullable(uuid),d.head_revision_id)
WHERE d.route=:route AND d.notebook_id=:notebook_id AND d.document_id=:document_id
  AND n.owner_account_id=:account_id AND d.head_revision_id IS NOT NULL
  AND NOT d.account_erased AND NOT n.account_erased
  AND content.knowledge_document_eligible(d.route,d.document_id);
