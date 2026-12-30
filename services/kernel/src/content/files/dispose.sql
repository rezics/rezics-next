WITH expired AS MATERIALIZED (
 SELECT id,owner_id FROM content.drive_version WHERE :version::boolean AND id=:id::uuid AND route=:route::integer
 AND due<=:at::text::timestamptz FOR UPDATE
), trash AS MATERIALIZED (
 SELECT id FROM content.drive_node WHERE NOT :version AND id=:id AND route=:route
 AND trashed_at<=:at::text::timestamptz-interval '30 days' FOR UPDATE
)
SELECT content.drive_dispose_version(id,owner_id,:at::text::timestamptz) FROM expired
UNION ALL
SELECT content.drive_dispose_node(n.id,n.owner_id,:at::text::timestamptz) FROM trash JOIN content.drive_owned n USING(id);
