-- Use the native exclusion indexes once per candidate interval and relevant activation.
SELECT w.venue_id, w.id,
       (SELECT true FROM openings.attempt a
        WHERE a.route=0 AND a.venue_id=w.venue_id AND a.status IN ('booked','fulfilled')
          AND a.slot && int8range(w.starts,w.ends,'[)') LIMIT 1) IS TRUE
       OR (SELECT true FROM openings.seat s
           WHERE s.route=0 AND s.account_id=:account_id AND NOT s.cancelled
             AND s.slot && int8range(w.starts,w.ends,'[)') LIMIT 1) IS TRUE AS occupied,
       ARRAY(
         SELECT k.resource FROM unnest(w.resources) AS k(resource)
         CROSS JOIN LATERAL (
           SELECT 1 FROM openings.activation a
           WHERE a.route=0 AND a.host_id=w.host_id AND a.resource=k.resource
             AND a.slot && int8range(w.starts,w.ends,'[)') LIMIT 1
         ) AS held
       ) AS blocked
FROM jsonb_to_recordset(:windows::jsonb)
  AS w(venue_id uuid, id uuid, host_id uuid, starts bigint, ends bigint, resources text[]);
