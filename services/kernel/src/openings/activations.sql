SELECT w.id, k.resource
FROM jsonb_to_recordset(:windows::jsonb) AS w(id uuid, starts bigint, ends bigint)
CROSS JOIN unnest(:resources::text[]) AS k(resource)
CROSS JOIN LATERAL (
  SELECT 1 FROM openings.activation a
  WHERE a.route=0 AND a.host_id=:host_id AND a.resource=k.resource
    AND a.slot && int8range(w.starts,w.ends,'[)')
  LIMIT 1
) AS occupied;
