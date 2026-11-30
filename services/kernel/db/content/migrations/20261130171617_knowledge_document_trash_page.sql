-- migrate:up
CREATE INDEX knowledge_document_trash_page
  ON content.knowledge_document (route, notebook_id, deleted_at DESC, document_id DESC)
  WHERE deleted_at IS NOT NULL AND purge_started_at IS NULL AND NOT purge_completed AND NOT account_erased;

-- migrate:down
DROP INDEX content.knowledge_document_trash_page;
