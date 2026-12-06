-- Seek the next distinct quotation so repeated statements for one source never
-- expand the number of candidate identities visited for this Subject page.
WITH RECURSIVE keys(n, published_at, id) AS (
  SELECT 0, :after_at::timestamptz, :after_id::uuid
  UNION ALL
  SELECT keys.n + 1, candidate.published_at, candidate.id
  FROM keys
  CROSS JOIN LATERAL (
    SELECT COALESCE(link.source_published_at, uuid_extract_timestamp(link.source_subject_id), 'epoch'::timestamptz)
      AS published_at, link.source_subject_id AS id
    FROM semantic.inbound_link AS link
    WHERE link.route = :route::integer AND link.subject_id = :subject_id::uuid
      AND link.present AND NOT link.suppressed AND link.source_type = 'schema:Quotation'
      AND link.context_id = '00000000-0000-8000-8000-000000000000'
      AND link.filter_value = '00000000-0000-0000-0000-000000000000'
      AND link.property IN ('schema:about', 'schema:spokenByCharacter')
      AND (COALESCE(link.source_published_at, uuid_extract_timestamp(link.source_subject_id), 'epoch'::timestamptz),
           link.source_subject_id) < (keys.published_at, keys.id)
    ORDER BY published_at DESC, id DESC
    LIMIT 1
  ) AS candidate
  WHERE keys.n < :limit::integer
)
SELECT keys.id, to_char(keys.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM keys
WHERE keys.n > 0
ORDER BY keys.n;
