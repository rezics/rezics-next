-- unbound: one current Messaging tenure and at most one bounded active roster.
SELECT peer.account_id AS "accountId", peer.membership_id AS "membershipId"
FROM messaging.member viewer
JOIN messaging.conversation c ON c.id = viewer.conversation_id
JOIN messaging.member peer ON peer.conversation_id = c.id AND peer.state = 'active'
WHERE viewer.conversation_id = :conversation_id::uuid
  AND viewer.account_id = :account_id::uuid AND viewer.membership_id = :membership_id::uuid
  AND viewer.state = 'active' AND c.retired_at IS NULL
  AND (c.kind = 'group' OR c.direct_state = 'open')
ORDER BY peer.account_id
LIMIT :take::integer;
