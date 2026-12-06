-- One routed Realm and optional inherited audience per selected source. A
-- direct Board action supplies only the audience key and uses its own scope.
WITH input AS NOT MATERIALIZED (
  SELECT :at::timestamptz AS at, :accounts::uuid[] AS accounts, :global_id::uuid AS global_id
)
SELECT wanted.id, a.board_id AS audience_id,
       a.board_id IS NULL OR a.visibility='published' AS public, scope.realm_id,
       r.visibility='public' AS realm_public, r.space_id,
       NOT EXISTS (
         SELECT 1 FROM unnest(input.accounts) AS actor(account_id)
         JOIN community.realm_ban ban ON ban.route=scope.realm_route AND ban.realm_id=scope.realm_id
           AND ban.account_id=actor.account_id
         WHERE ban.valid @> input.at LIMIT 1
       ) AS unbanned
FROM jsonb_to_recordset(:keys::jsonb)
  AS wanted(id uuid, place_route integer, place_id uuid, audience_route integer, audience_id uuid)
CROSS JOIN input
LEFT JOIN LATERAL (
  SELECT board_id, visibility, realm_id, route FROM content.board
  WHERE route=wanted.audience_route AND board_id=wanted.audience_id
    AND visibility IN ('published','protected') LIMIT 1
) a ON true
CROSS JOIN LATERAL (
  SELECT COALESCE(wanted.place_route, a.route) AS realm_route,
         CASE WHEN wanted.place_id IS NOT NULL THEN nullif(wanted.place_id, input.global_id)
              ELSE a.realm_id END AS realm_id
) scope
LEFT JOIN LATERAL (
  SELECT h.realm_id, h.space_id, h.visibility
  FROM community.realm h
  JOIN community.realm_revision rev
    ON rev.route=h.route AND rev.realm_id=h.realm_id AND rev.revision_id=h.head_revision_id
  JOIN community.space s ON s.route=h.route AND s.space_id=h.space_id
  JOIN community.space_revision sr
    ON sr.route=s.route AND sr.space_id=s.space_id AND sr.revision_id=s.head_revision_id
  WHERE h.route=scope.realm_route AND h.realm_id=scope.realm_id AND h.state='active' AND s.state='active'
    AND h.created_at<=input.at AND rev.created_at<=input.at
    AND s.created_at<=input.at AND sr.created_at<=input.at LIMIT 1
) r ON true
WHERE (wanted.place_id IS NOT NULL OR a.board_id IS NOT NULL)
  AND (wanted.audience_id IS NULL OR (a.board_id IS NOT NULL AND a.realm_id IS NOT DISTINCT FROM scope.realm_id))
  AND (scope.realm_id IS NULL OR r.realm_id IS NOT NULL);
