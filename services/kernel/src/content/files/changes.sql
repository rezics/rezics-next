SELECT seq::text AS sequence,node_id AS id,operation AS change
FROM content.drive_change WHERE owner_id=:owner::uuid AND seq>:since::text::bigint ORDER BY seq LIMIT 25;
