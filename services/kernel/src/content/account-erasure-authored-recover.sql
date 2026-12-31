-- A publication can precede projection into the author's home. Persist the
-- exact source keys before changing a Post, including across a lost reply
-- while clearing its old revisions. Never manufacture projection coordinates.
WITH stage AS (
  UPDATE content.account_erasure_progress p
  SET authored_page = COALESCE(p.authored_page, NULLIF(ARRAY(
    SELECT post_id FROM content.post
    WHERE author_account_id = :account_id::uuid
      AND ((availability = 'available' AND NOT author_erased)
        OR (availability = 'erased' AND purge_started_at IS NULL AND NOT purge_completed))
    ORDER BY route,post_id LIMIT 50
  ), '{}'::uuid[]))
  FROM access.erasure e,access.account a,core.partition_coverage placement
  WHERE p.route = :route::integer AND p.account_id = :account_id::uuid
    AND (e.route,e.account_id,e.at) = (p.route,p.account_id,p.erased_at) AND e.version = 1
    AND a.route = p.route AND a.account_id = p.account_id AND a.state = 'deleted' AND a.authn_fenced
    AND p.phase = 'authored' AND placement.singleton AND placement.ready
  RETURNING p.authored_page
)
SELECT 'post'::text AS item_kind, unnest(authored_page)::text AS item_id FROM stage;
