SELECT p.page_id AS id, p.version_id AS "versionId",
       p.settings->>'visibility' AS visibility, p.settings->>'name' AS name
FROM content.page p
JOIN access.account a ON a.route=p.route AND a.account_id=p.owner_id
WHERE p.route=:route::integer AND p.page_id=:page::uuid
  AND p.deleted_at IS NULL AND p.settings->>'visibility' IN ('public','unlisted')
  AND a.state='active' AND NOT a.authn_fenced
  AND NOT EXISTS (SELECT FROM content.erasure_fence f
                  WHERE f.route=p.route AND f.account_id=p.owner_id AND f.closed_at IS NOT NULL);
