SELECT p.package_version_id,p.output_bytes,p.output_key,p.output_sha256,p.script_hashes,p.style_hashes
FROM content.revision r
JOIN content.interactive_submission s
  ON s.route=r.route AND s.thread_id=r.thread_id AND s.post_id=r.post_id AND s.revision_id=r.revision_id
JOIN content.interactive_package p
  ON p.route=s.route AND p.package_version_id=s.package_version_id
    AND p.thread_id=s.thread_id AND p.post_id=s.post_id AND p.owner_id=s.author_id
JOIN content.post i
  ON i.route=r.route AND i.thread_id=r.thread_id AND i.post_id=r.post_id AND i.head_revision_id=r.revision_id
WHERE r.route=:route::integer AND r.thread_id=:thread::uuid AND r.post_id=:post::uuid
  AND r.revision_id=:revision::uuid AND i.visibility='published' AND r.availability='available'
  AND s.state='published' AND s.body_sha256=r.body_sha256 AND p.state='sealed'
  AND r.interactive_presentation->>'packageVersionId'=p.package_version_id::text
  AND r.interactive_presentation->>'kind'='web' AND r.interactive_presentation->>'version'='1'
  AND p.manifest->>'version'='1'
  AND NOT EXISTS (SELECT 1 FROM content.interactive_submission b
                  WHERE b.route=p.route AND b.package_version_id=p.package_version_id AND b.state='suspended');
