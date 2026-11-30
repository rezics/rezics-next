-- migrate:up
ALTER TABLE content.knowledge_notebook ADD COLUMN metadata_revision_id uuid NOT NULL DEFAULT gen_random_uuid();

-- migrate:down
ALTER TABLE content.knowledge_notebook DROP COLUMN metadata_revision_id;
