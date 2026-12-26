-- An empty covered page has one null key. A missing root is never EOF.
SELECT (
  SELECT l.catalogue_id FROM content.manuscript_title_locator l
  WHERE l.route = p.route AND l.editor_id = p.account_id
  ORDER BY l.catalogue_id LIMIT 1
) AS catalogue_id
FROM content.account_erasure_progress p
JOIN content.erasure_fence f USING (route, account_id)
JOIN access.erasure e USING (route, account_id)
JOIN access.account a USING (route, account_id)
WHERE p.route = :route::integer AND p.account_id = :editor_id::uuid
  AND p.phase = 'manuscripts' AND p.step = :step::text::bigint AND p.cursor IS NULL
  AND f.closed_at IS NOT NULL AND date_trunc('milliseconds', e.at) = p.erased_at
  AND a.state = 'deleted' AND a.authn_fenced
  AND NOT EXISTS (
    SELECT 1 FROM access.erasure_acknowledgement ack
    WHERE ack.route = p.route AND ack.account_id = p.account_id AND ack.participant = 'content'
  )
FOR SHARE OF p, f, e, a;
