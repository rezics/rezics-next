-- Retained references (reports, Trash) can live on another home and outlive
-- the selected head. Resolve only their exact native Thread audience.
SELECT k.id, k.kind
FROM jsonb_to_recordset(:keys::jsonb) AS k(route integer, kind text, id uuid)
LEFT JOIN content.media m
  ON k.kind = 'media' AND m.route = k.route AND m.media_id = k.id AND m.purpose = 'post-image'
LEFT JOIN content.post p
  ON p.route = k.route AND p.post_id = CASE
    WHEN k.kind = 'post' THEN k.id
    WHEN k.kind = 'media' THEN COALESCE(m.claimed_item_id, m.container_id)
  END
JOIN content.thread t
  ON t.route = k.route AND t.thread_id = CASE
    WHEN k.kind = 'thread' THEN k.id
    WHEN k.kind = 'post' THEN p.thread_id
    WHEN k.kind = 'media' THEN COALESCE(p.thread_id, m.container_id)
  END
WHERE t.interactive_pilot;
