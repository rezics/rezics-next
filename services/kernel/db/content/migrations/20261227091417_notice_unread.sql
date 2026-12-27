-- migrate:up
-- Drain old Inbox writers before this transaction. The opening locks cover the
-- exact receipt copy and both index builds through removal of the old relation.
ALTER TABLE content.notice ADD COLUMN acknowledged_at timestamptz;
LOCK TABLE content.notice_ack IN ACCESS EXCLUSIVE MODE;

UPDATE content.notice AS n
SET acknowledged_at = ack.acknowledged_at
FROM content.notice_ack AS ack
WHERE (n.route, n.recipient_id, n.notice_id) = (ack.route, ack.account_id, ack.notice_id);

DROP TABLE content.notice_ack;
CREATE INDEX notice_recipient_unread_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC)
WHERE acknowledged_at IS NULL;
CREATE INDEX notice_recipient_unread_kind_idx ON content.notice (route, recipient_id, kind, created_at DESC, notice_id DESC)
WHERE acknowledged_at IS NULL;

-- migrate:down
LOCK TABLE content.notice IN ACCESS EXCLUSIVE MODE;
CREATE TABLE content.notice_ack (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    notice_id uuid NOT NULL,
    acknowledged_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    CONSTRAINT notice_ack_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT notice_ack_check1 CHECK ((route = ((get_byte(uuid_send(notice_id), 10) * 256) + get_byte(uuid_send(notice_id), 11)))),
    CONSTRAINT notice_ack_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT notice_ack_pkey PRIMARY KEY (route, account_id, notice_id)
);
ALTER TABLE content.notice_ack
    ADD CONSTRAINT notice_ack_route_notice_id_fkey
    FOREIGN KEY (route, notice_id)
    REFERENCES content.notice(route, notice_id) ON DELETE CASCADE;

INSERT INTO content.notice_ack (route, account_id, notice_id, acknowledged_at)
SELECT route, recipient_id, notice_id, acknowledged_at
FROM content.notice WHERE acknowledged_at IS NOT NULL;

DROP INDEX content.notice_recipient_unread_kind_idx;
DROP INDEX content.notice_recipient_unread_idx;
ALTER TABLE content.notice DROP COLUMN acknowledged_at;
