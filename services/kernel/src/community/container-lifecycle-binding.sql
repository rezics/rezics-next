SELECT r.realm_id, r.context_id, r.head_revision_id,
       r.lifecycle_version::text AS realm_version,
       (SELECT p.publication_id FROM community.publication_head p
        WHERE p.route = r.route AND p.realm_id = r.realm_id AND p.subject_id = :subject::nullable(uuid)
          AND r.context_id IS NOT NULL AND p.verdict = 'adopt') AS publication_id
FROM community.realm r
WHERE r.route = :route::integer AND r.realm_id = :id::uuid
  AND r.state = 'active' AND r.created_at <= :at::timestamptz;
