SELECT p.head_revision_id, :subject_id::uuid = ANY (r.subject_ids) AS direct
FROM content.post p
JOIN content.revision r
  ON (r.route,r.thread_id,r.post_id,r.revision_id)=(p.route,p.thread_id,p.post_id,p.head_revision_id)
WHERE p.route=:route::integer AND p.thread_id=:thread_id::uuid AND p.post_id=:catalogue_id::uuid
  AND p.visibility = 'published' AND p.availability='available' AND NOT p.author_erased
  AND r.availability='available'
LIMIT 1;
