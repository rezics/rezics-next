-- Page raw keys first so an expired prompt or unavailable owner never
-- forces a scan through the rest of this account's inbox.
WITH page AS MATERIALIZED (
  SELECT notice_id, venue_id, round_id, kind, slot, created_at, host_id
  FROM openings.notice
  WHERE route=0 AND account_id=:account_id AND notice_id<:after
  ORDER BY notice_id DESC LIMIT 21
)
SELECT p.notice_id, p.venue_id, p.round_id, p.kind, p.created_at::float8 AS created_at, v.owner_id,
       CASE WHEN p.kind IN ('poll','confirm','ready') THEN v.definition->>'title'
            ELSE a.snapshot->'terms'->>'title' END AS title,
       CASE WHEN p.kind IN ('poll','confirm','ready') THEN v.definition->>'venue'
            ELSE a.snapshot->'terms'->>'venue' END AS venue,
       CASE WHEN p.kind IN ('poll','confirm') THEN
         least((v.current_round->>'deadline')::float8, (i.preferences->>'until')::float8)
       END AS deadline,
       CASE
         WHEN p.slot='booking' THEN a.status=p.kind AND s.account_id IS NOT NULL
         WHEN p.kind='released' THEN a.round_id IS NOT NULL AND i.intent_id IS NOT NULL AND s.account_id IS NULL
         WHEN v.retired OR (v.current_round->>'roundId')::uuid IS DISTINCT FROM p.round_id THEN false
         WHEN p.kind='ready' THEN v.owner_id=:account_id AND v.current_round->>'windowId' IS NOT NULL
         WHEN i.intent_id IS NULL OR i.booking IS NOT NULL THEN false
         WHEN p.kind='poll' THEN v.current_round->>'windowId' IS NULL AND i.available IS NULL
         WHEN p.kind='confirm' THEN v.current_round->>'windowId' IS NOT NULL
              AND i.invited IS NOT NULL AND i.accepted IS NULL
         ELSE false
       END AS admitted
FROM page p
LEFT JOIN openings.venue v ON v.route=0 AND v.id=p.venue_id AND v.owner_id=p.host_id
LEFT JOIN openings.intent i ON i.route=0 AND i.venue_id=p.venue_id AND i.account_id=:account_id
LEFT JOIN openings.attempt a ON a.route=0 AND a.venue_id=p.venue_id AND a.round_id=p.round_id
LEFT JOIN openings.seat s ON s.route=0 AND s.venue_id=p.venue_id AND s.round_id=p.round_id AND s.account_id=:account_id
ORDER BY p.notice_id DESC;
