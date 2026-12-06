-- unbound: membership audience of a bounded set of locked Messaging conversations.
WITH input AS (
  SELECT :conversation_id::nullable(uuid) AS conversation_id,
         :refresh_ids::uuid[] AS refresh_ids,
         :message_id::nullable(uuid) AS message_id,
         :read_account_id::nullable(uuid) AS read_account_id,
         :excluded_account_id::nullable(uuid) AS excluded_account_id,
         :departed_account_ids::uuid[] AS departed_account_ids,
         :retained_positions::integer AS retained_positions
), audience AS (
  SELECT
    member.account_id,
    CASE
      WHEN input.conversation_id IS NULL THEN 'conversations'
      WHEN input.read_account_id IS NOT NULL THEN 'read'
      WHEN input.message_id IS NOT NULL AND conversation.direct_state IS DISTINCT FROM 'pending' THEN 'message'
      ELSE 'conversations'
    END AS kind,
    conversation.id AS conversation_id,
    member.membership_id,
    input.message_id
  FROM input
  JOIN messaging.conversation ON conversation.id = ANY(
    CASE WHEN input.conversation_id IS NULL THEN input.refresh_ids ELSE ARRAY[input.conversation_id] END
  )
  JOIN messaging.member ON member.conversation_id = conversation.id
  WHERE (input.read_account_id IS NULL OR member.account_id = input.read_account_id)
    AND (
      input.message_id IS NULL
      OR conversation.direct_state = 'pending'
      OR member.state = 'active'
    )
), candidates AS (
  SELECT audience.account_id, audience.kind,
         CASE WHEN audience.kind <> 'conversations' THEN audience.conversation_id END AS conversation_id,
         CASE WHEN audience.kind <> 'conversations' THEN audience.membership_id END AS membership_id,
         CASE WHEN audience.kind = 'message' THEN audience.message_id END AS message_id
  FROM audience
  UNION
  SELECT departed.account_id, 'conversations', NULL, NULL, NULL
  FROM input CROSS JOIN LATERAL unnest(input.departed_account_ids) AS departed(account_id)
  WHERE input.conversation_id IS NULL
), target AS MATERIALIZED (
  SELECT candidates.* FROM candidates CROSS JOIN input
  WHERE candidates.account_id IS DISTINCT FROM input.excluded_account_id
), head AS (
  INSERT INTO messaging.delivery_head (account_id, position)
  SELECT account_id, 1 FROM target ORDER BY account_id
  ON CONFLICT (account_id) DO UPDATE SET position = messaging.delivery_head.position + 1
  RETURNING account_id, position
), trimmed AS (
  DELETE FROM messaging.delivery_change AS previous
  USING head CROSS JOIN input
  WHERE previous.account_id = head.account_id AND previous.position = head.position - input.retained_positions
), appended AS (
  INSERT INTO messaging.delivery_change (account_id, position, kind, conversation_id, membership_id, message_id)
  SELECT head.account_id, head.position, target.kind,
         target.conversation_id, target.membership_id, target.message_id
  FROM head JOIN target USING (account_id)
  RETURNING account_id
)
SELECT account_id FROM appended LIMIT :recipient_limit::integer;
