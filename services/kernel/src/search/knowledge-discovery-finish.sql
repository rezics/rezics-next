WITH removed AS (
  DELETE FROM search.knowledge_discovery_due
  WHERE document_id=:document_id::uuid AND publication_id=:publication_id::uuid AND attempt=:attempt::uuid
  RETURNING true AS finished
)
SELECT finished FROM removed LIMIT 1;
