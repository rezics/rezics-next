SELECT w.id FROM jsonb_to_recordset(:windows::jsonb) AS w(id uuid, starts bigint, ends bigint)
CROSS JOIN LATERAL (
  SELECT 1 FROM openings.attempt a
  WHERE a.route=0 AND a.venue_id=:id AND a.status IN ('booked','fulfilled')
    AND a.slot && int8range(w.starts, w.ends, '[)')
  LIMIT 1
) AS overlap;
