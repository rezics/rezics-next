INSERT INTO openings.seat (venue_id, round_id, host_id, account_id, activity_id, seats, unit_price, slot)
SELECT :id, :round_id, i.host_id, i.account_id, i.invited, (i.preferences->>'seats')::integer,
       b.unit_price, int8range(:starts::bigint,:ends::bigint,'[)')
FROM jsonb_to_recordset(:booked::jsonb) AS b(intent_id uuid, activity_id uuid, unit_price bigint)
JOIN openings.intent i ON i.route=0 AND i.venue_id=:id AND i.intent_id=b.intent_id
WHERE i.invited=b.activity_id AND i.accepted IS TRUE AND i.booking IS NULL
ORDER BY i.account_id;
