-- Select at most one page and the next raw key. Each branch seeks in its
-- matching index, including the sparse reviewer and status-filtered cases.
WITH args AS NOT MATERIALIZED (
  SELECT :owner::nullable(uuid) AS owner,:state::nullable(text) AS state,:before::uuid AS "before"
), candidates AS MATERIALIZED (
  (SELECT s.route,s.approval_id FROM content.interactive_submission s,args a
   WHERE a.owner IS NULL AND a.state IS NULL AND s.approval_id<a."before"
   ORDER BY s.approval_id DESC LIMIT 17)
  UNION ALL
  (SELECT s.route,s.approval_id FROM content.interactive_submission s,args a
   WHERE a.owner IS NULL AND s.state=a.state AND s.approval_id<a."before"
   ORDER BY s.approval_id DESC LIMIT 17)
  UNION ALL
  (SELECT s.route,s.approval_id FROM content.interactive_submission s,args a
   WHERE s.author_id=a.owner AND a.state IS NULL AND s.approval_id<a."before"
   ORDER BY s.approval_id DESC LIMIT 17)
  UNION ALL
  (SELECT s.route,s.approval_id FROM content.interactive_submission s,args a
   WHERE s.author_id=a.owner AND s.state=a.state AND s.approval_id<a."before"
   ORDER BY s.approval_id DESC LIMIT 17)
)
SELECT s.approval_id,s.package_version_id,s.thread_id,s.author_id,s.author_principal_id,s.place_id,
       s.state,s.version,s.title,s.excerpt,s.reason,s.post_id,s.revision_id,s.created_at,s.updated_at,
       p.source_sha256,p.source_bytes,p.output_sha256,p.output_bytes,
       (p.expires_at IS NULL OR p.expires_at>statement_timestamp()) AND p.state='sealed'
         AND (s.post_id IS NULL OR (i.availability='available' AND i.visibility='published'
           AND EXISTS (SELECT 1 FROM content.revision v WHERE v.route=s.route AND v.revision_id=s.revision_id AND v.availability='available')
           AND NOT EXISTS (SELECT 1 FROM content.post_revision_restriction r
             WHERE r.route=s.route AND r.revision_id=s.revision_id AND r.lifted_at IS NULL))) AS live
FROM candidates c
JOIN content.interactive_submission s ON s.route=c.route AND s.approval_id=c.approval_id
JOIN content.interactive_package p ON p.route=s.route AND p.package_version_id=s.package_version_id
LEFT JOIN content.post i ON i.route=s.route AND i.thread_id=s.thread_id AND i.post_id=s.post_id
ORDER BY s.approval_id DESC;
