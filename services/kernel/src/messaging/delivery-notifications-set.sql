-- unbound: updates one verified Messaging recipient's own notification preference.
INSERT INTO messaging.delivery_head (account_id, notify)
VALUES (:account_id::uuid, :enabled::boolean)
ON CONFLICT (account_id) DO UPDATE SET notify = EXCLUDED.notify
RETURNING notify;
