-- One routed keyset. The raw page advances even if a later account check removes every record.
WITH input AS NOT MATERIALIZED (
  SELECT :home::integer AS home, :after_route::integer AS after_route, :after_id::uuid AS after_id
)
SELECT t.route, t.id::text AS id
FROM input i CROSS JOIN templates.creation_template t
WHERE t.route >= i.home * 16 AND t.route < (i.home + 1) * 16
  AND (t.route, t.id) > (i.after_route, i.after_id)
  AND t.visibility = 'public' AND t.realm_id IS NULL AND t.published IS NOT NULL AND NOT t.retired
ORDER BY t.route, t.id
LIMIT :size::integer;
