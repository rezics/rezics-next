-- A reselected publication can race its old worker's empty read.
-- Preserve unclaimed work. A new claim replaces any in-flight attempt.
INSERT INTO search.knowledge_discovery_due AS due(document_id,publication_id)
VALUES (:document_id::uuid,:publication_id::uuid)
ON CONFLICT (document_id,publication_id) DO UPDATE
SET due_at=LEAST(due.due_at,EXCLUDED.due_at),attempt=NULL
WHERE due.attempt IS NOT NULL;
