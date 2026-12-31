INSERT INTO search.knowledge_discovery_due(document_id,publication_id)
VALUES (:document_id::uuid,:publication_id::uuid) ON CONFLICT DO NOTHING;
