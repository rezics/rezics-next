-- unbound: membership audience of one locked Messaging conversation.
WITH input AS (
  SELECT :conversation_id::uuid AS conversation_id,
         :message_id::nullable(uuid) AS message_id,
         :read_account_id::nullable(uuid) AS read_account_id,
         :departed_account_ids::uuid[] AS departed_account_ids,
         :retained_positions::integer AS retained_positions
), target AS MATERIALIZED (
  SELECT
    member.account_id,
    CASE
      WHEN input.read_account_id IS NOT NULL THEN 'read'
      WHEN input.message_id IS NOT NULL AND conversation.direct_state IS DISTINCT FROM 'pending' THEN 'message'
      ELSE 'conversations'
    END AS kind,
    member.membership_id
  FROM input
  JOIN messaging.member ON member.conversation_id = input.conversation_id
  JOIN messaging.conversation ON conversation.id = input.conversation_id
  WHERE (input.read_account_id IS NULL OR member.account_id = input.read_account_id)
    AND (
      input.message_id IS NULL
      OR conversation.direct_state = 'pending'
      OR member.state = 'active'
    )
  UNION ALL
  SELECT departed.account_id, 'conversations', NULL
  FROM input CROSS JOIN LATERAL unnest(input.departed_account_ids) AS departed(account_id)
  WHERE NOT EXISTS (
    SELECT 1 FROM messaging.member
    WHERE conversation_id = input.conversation_id AND account_id = departed.account_id
  )
), head AS (
  INSERT INTO messaging.delivery_head (account_id, position)
  SELECT account_id, 1 FROM target ORDER BY account_id
  ON CONFLICT (account_id) DO UPDATE SET position = messaging.delivery_head.position + 1
  RETURNING account_id, position
), trimmed AS (
  DELETE FROM messaging.delivery_change AS previous
  USING head CROSS JOIN input
  WHERE previous.account_id = head.account_id AND previous.position = head.position - input.retained_positions
)
INSERT INTO messaging.delivery_change (account_id, position, kind, conversation_id, membership_id, message_id)
SELECT head.account_id, head.position, target.kind,
       CASE WHEN target.kind <> 'conversations' THEN input.conversation_id END,
       CASE WHEN target.kind <> 'conversations' THEN target.membership_id END,
       CASE WHEN target.kind = 'message' THEN input.message_id END
FROM head JOIN target USING (account_id) CROSS JOIN input;
