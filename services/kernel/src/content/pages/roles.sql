-- The owner has precedence over direct grants, then a deterministic organization grant.
-- Only a current organization owner can exercise the Page owner role.
SELECT DISTINCT ON (t.page_id) t.page_id, t.account_id, t.role
FROM unnest(:routes::integer[], :ids::uuid[]) wanted(route, id)
JOIN content.page_team t ON t.route=wanted.route AND t.page_id=wanted.id
WHERE t.account_id=:actor::uuid OR EXISTS (
  SELECT FROM access.organization_member m
  JOIN access.account a ON a.route=m.route AND a.account_id=m.organization_id
  WHERE m.route=get_byte(uuid_send(t.account_id),10)*256+get_byte(uuid_send(t.account_id),11)
    AND m.organization_id=t.account_id AND m.member_account_id=:actor::uuid
    AND a.kind='organization' AND a.state='active' AND NOT a.authn_fenced
    AND upper_inf(m.valid) AND m.valid @> :at::text::timestamptz
    AND (t.role<>'owner' OR m.role='owner')
)
ORDER BY t.page_id, (t.role='owner') DESC, (t.account_id=:actor::uuid) DESC,
  CASE t.role WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 WHEN 'author' THEN 3 WHEN 'designer' THEN 4 ELSE 5 END,
  t.account_id;
