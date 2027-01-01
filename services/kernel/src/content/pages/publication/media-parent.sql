SELECT a.page_id,a.author_id,p.owner_id,p.settings->>'visibility' AS visibility
FROM content.blog_article a
JOIN content.page p USING(route,page_id)
JOIN access.account owner ON owner.route=p.route AND owner.account_id=p.owner_id
WHERE a.route=:route::integer AND a.article_id=:article::uuid AND a.removed_at IS NULL
  AND p.deleted_at IS NULL AND owner.state='active' AND NOT owner.authn_fenced
  AND NOT EXISTS (SELECT FROM content.erasure_fence f
                  WHERE f.route=p.route AND f.account_id=p.owner_id AND f.closed_at IS NOT NULL);
