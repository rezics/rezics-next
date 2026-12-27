SELECT k.account_id, w.id
FROM unnest(:accounts::uuid[]) AS k(account_id)
CROSS JOIN jsonb_to_recordset(:windows::jsonb) AS w(id uuid, starts bigint, ends bigint)
CROSS JOIN LATERAL (
  SELECT 1 FROM openings.seat s
  WHERE s.route=0 AND s.account_id=k.account_id AND NOT s.cancelled
    AND s.slot && int8range(w.starts, w.ends, '[)')
  LIMIT 1
) AS overlap;
