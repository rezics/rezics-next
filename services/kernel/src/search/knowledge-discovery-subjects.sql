INSERT INTO search.knowledge_discovery_subject(subject_id, sequence)
SELECT id, 0 FROM unnest(:subject_ids::uuid[]) AS target(id)
ORDER BY id
ON CONFLICT DO NOTHING;
