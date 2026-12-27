INSERT INTO openings.activation (venue_id, round_id, host_id, resource, slot)
SELECT :id, :round_id, :host_id, resource, int8range(:starts::bigint,:ends::bigint,'[)')
FROM unnest(:resources::text[]) AS r(resource) ORDER BY resource;
