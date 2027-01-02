-- The direct account sorts before organization sources. A source with no remaining Page
-- produces a null cursor row so progress never requires an unbounded membership search.
WITH sources AS MATERIALIZED (
  SELECT '00000000-0000-0000-0000-000000000000'::uuid AS source, :actor::uuid AS account_id
  WHERE :anchor::uuid='00000000-0000-0000-0000-000000000000'
    AND :before::uuid<>'00000000-0000-0000-0000-000000000000'
  UNION ALL
  (SELECT group_id, group_id
   FROM access.membership_inverse
   WHERE route=:route::integer AND account_id=:actor::uuid AND kind='organization'
     AND group_id>=:anchor::uuid
     AND (group_id<>:anchor::uuid OR :before::uuid<>'00000000-0000-0000-0000-000000000000')
   ORDER BY group_id LIMIT :size::integer)
  ORDER BY source LIMIT :size::integer
), candidates AS MATERIALIZED (
  SELECT s.source, s.account_id, g.route, g.page_id
  FROM sources s
  LEFT JOIN LATERAL (
    SELECT t.route, t.page_id
    FROM content.page_team t
    WHERE t.account_id=s.account_id AND t.deleted=:deleted::boolean
      AND t.page_id < CASE WHEN s.source=:anchor::uuid THEN :before::uuid
                           ELSE 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid END
    ORDER BY t.page_id DESC LIMIT :size::integer
  ) g ON true
  ORDER BY s.source, g.page_id DESC LIMIT :size::integer
)
SELECT c.source, c.account_id, c.page_id, p.settings, p.version_id,
       (a.account_id IS NOT NULL AND (p.deleted_at IS NOT NULL)=:deleted::boolean) AS available
FROM candidates c
LEFT JOIN content.page p ON p.route=c.route AND p.page_id=c.page_id
LEFT JOIN access.account a ON a.route=p.route AND a.account_id=p.owner_id
  AND a.state='active' AND NOT a.authn_fenced
  AND NOT EXISTS (SELECT FROM content.erasure_fence f
                  WHERE f.route=p.route AND f.account_id=p.owner_id AND f.closed_at IS NOT NULL)
ORDER BY c.source, c.page_id DESC;
