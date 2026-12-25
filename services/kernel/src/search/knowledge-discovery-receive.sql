-- The cut for each Subject includes only committed additions. Redelivery consumes no sequence.
WITH locked AS MATERIALIZED (
  SELECT subject_id, sequence FROM search.knowledge_discovery_subject
  WHERE subject_id = ANY(:subject_ids::uuid[])
  ORDER BY subject_id FOR UPDATE
), added AS (
  INSERT INTO search.knowledge_discovery_association
    (subject_id, document_id, publication_id, revision_id, published_at, sequence)
  SELECT subject_id, :document_id::uuid, :publication_id::uuid, :revision_id::uuid,
         :published_at::text::timestamptz, sequence + 1
  FROM locked ORDER BY subject_id
  ON CONFLICT (subject_id, publication_id) DO NOTHING
  RETURNING subject_id, sequence
)
UPDATE search.knowledge_discovery_subject s SET sequence = a.sequence
FROM added a WHERE s.subject_id = a.subject_id;
