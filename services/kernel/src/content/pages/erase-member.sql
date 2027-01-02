SELECT t.route,t.page_id FROM content.page_team t
JOIN content.page p ON p.route=t.route AND p.page_id=t.page_id
WHERE t.account_id=:account::uuid AND t.role<>'owner'
ORDER BY t.route,t.page_id LIMIT 1 FOR UPDATE OF p;
