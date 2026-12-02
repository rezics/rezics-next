-- unbound: one verified Messaging recipient, exact key and fixed cursor window.
WITH input AS (
  SELECT :account_id::uuid AS account_id, :after::nullable(bigint) AS after_position,
         :retained_positions::integer AS retained_positions, :page_limit::integer AS page_limit
), head AS (
  SELECT input.account_id, input.after_position, input.retained_positions,
         COALESCE(saved.position, 0) AS position, COALESCE(saved.notify, false) AS notify
  FROM input LEFT JOIN messaging.delivery_head AS saved USING (account_id)
)
SELECT head.position::text AS head_position, head.notify AS notification_enabled,
       q.position::text AS seen_position,
       CASE
         WHEN q.kind = 'conversations' THEN 'conversations'
         WHEN member.membership_id IS NOT NULL AND q.kind = 'read' THEN 'read'
         WHEN member.membership_id IS NOT NULL AND message.id IS NOT NULL
              AND message.position >= member.first_position THEN 'message'
       END AS visible_kind,
       q.conversation_id, q.message_id,
       COALESCE(
         head.notify AND message.position > member.read_position AND message.sender_account_id <> head.account_id,
         false
       ) AS notify
FROM head
LEFT JOIN LATERAL (
  SELECT changes.position, changes.kind, changes.conversation_id, changes.membership_id, changes.message_id
  FROM messaging.delivery_change AS changes
  WHERE changes.account_id = head.account_id
    AND changes.position > head.after_position
    AND head.after_position BETWEEN GREATEST(0, head.position - head.retained_positions) AND head.position
  ORDER BY changes.position
  LIMIT (SELECT page_limit FROM input)
) q ON true
LEFT JOIN messaging.member
  ON member.conversation_id = q.conversation_id AND member.account_id = head.account_id
  AND member.membership_id = q.membership_id AND member.state = 'active'
LEFT JOIN messaging.message
  ON message.conversation_id = q.conversation_id AND message.id = q.message_id
ORDER BY q.position;
