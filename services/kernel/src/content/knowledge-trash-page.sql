WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :notebook_id::uuid AS notebook_id,
         :cutoff::timestamptz AS cutoff,
         COALESCE(:after_at::nullable(timestamptz), 'infinity'::timestamptz) AS after_at,
         COALESCE(:after_id::nullable(uuid), 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid) AS after_id,
         lower(:title_query::text) AS title_query
), candidates AS MATERIALIZED (
  SELECT d.route, d.document_id, d.head_revision_id, d.deleted_at
  FROM content.knowledge_document d CROSS JOIN input i
  WHERE d.route=i.route AND d.notebook_id=i.notebook_id
    AND d.deleted_at IS NOT NULL AND d.deleted_at>i.cutoff
    AND d.purge_started_at IS NULL AND NOT d.purge_completed AND NOT d.account_erased
    AND (d.deleted_at,d.document_id)<(i.after_at,i.after_id)
  ORDER BY d.deleted_at DESC,d.document_id DESC
  LIMIT :limit::integer
)
SELECT c.document_id, c.deleted_at,
       to_char(c.deleted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS deleted_at_key,
       r.title
FROM candidates c CROSS JOIN input i
LEFT JOIN content.knowledge_revision r
  ON r.route=c.route AND r.document_id=c.document_id AND r.revision_id=c.head_revision_id
 AND strpos(lower(r.title),i.title_query)>0
 AND content.knowledge_document_eligible(c.route,c.document_id,true)
ORDER BY c.deleted_at DESC,c.document_id DESC;
