-- unbound: membership audience of one locked Messaging conversation.
WITH target AS MATERIALIZED (
  SELECT
    member.account_id,
    CASE
      WHEN :read_account_id::uuid IS NOT NULL THEN 'read'
      WHEN :message_id::uuid IS NOT NULL AND conversation.direct_state IS DISTINCT FROM 'pending' THEN 'message'
      ELSE 'conversations'
    END AS kind,
    member.membership_id
  FROM messaging.member
  JOIN messaging.conversation ON conversation.id = member.conversation_id
  WHERE member.conversation_id = :conversation_id::uuid
    AND (:read_account_id::uuid IS NULL OR member.account_id = :read_account_id::uuid)
    AND (
      :message_id::uuid IS NULL
      OR conversation.direct_state = 'pending'
      OR member.state = 'active'
    )
  UNION ALL
  SELECT departed.account_id, 'conversations', NULL
  FROM unnest(:departed_account_ids::uuid[]) AS departed(account_id)
  WHERE NOT EXISTS (
    SELECT 1 FROM messaging.member
    WHERE conversation_id = :conversation_id::uuid AND account_id = departed.account_id
  )
), head AS (
  INSERT INTO messaging.delivery_head (account_id, position)
  SELECT account_id, 1 FROM target ORDER BY account_id
  ON CONFLICT (account_id) DO UPDATE SET position = messaging.delivery_head.position + 1
  RETURNING account_id, position
), trimmed AS (
  DELETE FROM messaging.delivery_change AS previous
  USING head
  WHERE previous.account_id = head.account_id AND previous.position = head.position - :retained_positions::integer
)
INSERT INTO messaging.delivery_change (account_id, position, kind, conversation_id, membership_id, message_id)
SELECT head.account_id, head.position, target.kind,
       CASE WHEN target.kind <> 'conversations' THEN :conversation_id::uuid END,
       CASE WHEN target.kind <> 'conversations' THEN target.membership_id END,
       CASE WHEN target.kind = 'message' THEN :message_id::uuid END
FROM head JOIN target USING (account_id);
