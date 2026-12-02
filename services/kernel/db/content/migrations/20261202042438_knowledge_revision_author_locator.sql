-- migrate:up
CREATE INDEX knowledge_revision_author_locator
  ON content.knowledge_revision (author_account_id, route, document_id, revision_id)
  WHERE author_account_id IS NOT NULL;

-- migrate:down
DROP INDEX content.knowledge_revision_author_locator;
