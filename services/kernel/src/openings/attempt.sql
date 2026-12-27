INSERT INTO openings.attempt (venue_id, round_id, status, snapshot, slot)
VALUES (:id, :round_id, :status, :snapshot::jsonb,
  CASE WHEN :status='booked' THEN int8range(:starts::bigint, :ends::bigint, '[)') END);
