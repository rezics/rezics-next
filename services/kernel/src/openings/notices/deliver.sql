INSERT INTO openings.notice (venue_id, host_id, account_id, slot, round_id, notice_id, kind, created_at)
SELECT :id, :host_id, n.account_id, n.slot, :round_id, n.notice_id, n.kind, :now::bigint
FROM jsonb_to_recordset(:changes::jsonb) AS n(account_id uuid, slot text, notice_id uuid, kind text)
ON CONFLICT (route, venue_id, account_id, slot) DO UPDATE
SET round_id=EXCLUDED.round_id, notice_id=EXCLUDED.notice_id, kind=EXCLUDED.kind, created_at=EXCLUDED.created_at;
