SELECT account_id AS "accountId", role
FROM content.page_team
WHERE route=:route::integer AND page_id=:page::uuid AND role<>'owner'
ORDER BY account_id LIMIT 32;
