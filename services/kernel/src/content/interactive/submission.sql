SELECT s.approval_id,s.package_version_id,s.thread_id,s.author_id,s.author_principal_id,s.place_id,
       s.state,s.version,s.title,s.excerpt,s.reason,s.post_id,s.revision_id,s.created_at,s.updated_at,
       s.target,s.draft,s.licence,s.media_ids,s.cover_image_id,s.subject_id,s.subject_ids,
       CASE WHEN :detail::boolean THEN s.body END AS body, s.body_sha256,
       (s.state='published' AND i.head_revision_id<>s.revision_id
        AND i.author_account_id=s.author_id AND i.availability='available' AND i.visibility='published'
        AND NOT EXISTS (SELECT 1 FROM content.interactive_submission b WHERE b.route=s.route
          AND b.package_version_id=s.package_version_id AND b.state='suspended')) AS earlier,
       p.source_sha256,p.source_bytes,p.output_sha256,p.output_bytes
FROM content.interactive_submission s
JOIN content.interactive_package p ON p.route=s.route AND p.package_version_id=s.package_version_id
LEFT JOIN content.post i ON i.route=s.route AND i.thread_id=s.thread_id AND i.post_id=s.post_id
WHERE s.route=:route::integer AND s.approval_id=:approval::uuid AND p.state='sealed'
  AND (s.post_id IS NULL OR (i.availability='available' AND i.visibility='published'
    AND EXISTS (SELECT 1 FROM content.revision v WHERE v.route=s.route AND v.revision_id=s.revision_id AND v.availability='available')
    AND NOT EXISTS (SELECT 1 FROM content.post_revision_restriction r
      WHERE r.route=s.route AND r.revision_id=s.revision_id AND r.lifted_at IS NULL)))
  AND (p.expires_at IS NULL OR p.expires_at>statement_timestamp());
