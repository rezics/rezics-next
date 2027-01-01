SELECT p.route, p.page_id, p.owner_id, p.version_id, p.publication_version_id, p.settings, p.theme, p.classification,
       p.deleted_at IS NOT NULL AS deleted
FROM unnest(:routes::integer[], :ids::uuid[]) wanted(route, id)
JOIN content.page p ON p.route=wanted.route AND p.page_id=wanted.id
JOIN access.account a ON a.route=p.route AND a.account_id=p.owner_id
WHERE a.state='active' AND NOT a.authn_fenced
  AND NOT EXISTS (SELECT FROM content.erasure_fence f
                  WHERE f.route=p.route AND f.account_id=p.owner_id AND f.closed_at IS NOT NULL);
