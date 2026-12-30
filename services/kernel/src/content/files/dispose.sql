-- Only abandoned or superseded upload scratch can reach object disposal.
WITH expired AS MATERIALIZED (
 SELECT id,owner_id FROM content.drive_version WHERE id=:id::uuid AND route=:route::integer
 AND state IN ('staged','removing') AND due<=:at::text::timestamptz FOR UPDATE
)
SELECT content.drive_dispose_version(id,owner_id,:at::text::timestamptz) FROM expired;
