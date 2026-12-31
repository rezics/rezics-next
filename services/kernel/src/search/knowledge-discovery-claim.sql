WITH due AS MATERIALIZED (
  SELECT document_id,publication_id FROM search.knowledge_discovery_due
  WHERE due_at<=statement_timestamp()
  ORDER BY due_at,document_id,publication_id LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE search.knowledge_discovery_due k SET due_at=clock_timestamp()+interval '35 seconds',attempt=gen_random_uuid()
  FROM due WHERE (k.document_id,k.publication_id)=(due.document_id,due.publication_id)
  RETURNING k.document_id,k.publication_id,k.attempt
)
SELECT * FROM claimed LIMIT 1;
