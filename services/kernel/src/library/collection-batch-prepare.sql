WITH input AS NOT MATERIALIZED (SELECT :route::integer AS route, :source_id::uuid AS source_id, :destination_id::uuid AS destination_id)
SELECT member.member_id AS id, member.target_family AS "targetFamily", member.target_id AS "targetId"
FROM input CROSS JOIN unnest(ARRAY[input.source_id,input.destination_id]) parent(id)
CROSS JOIN unnest(:ids::uuid[]) requested(id)
CROSS JOIN LATERAL (
  SELECT m.member_id, m.target_family, m.target_id
  FROM library.collection_member m
  WHERE m.route=input.route AND m.collection_id=parent.id AND m.member_id=requested.id
    AND m.deletion_id IS NULL
) member;
