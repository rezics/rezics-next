-- migrate:up
DROP FUNCTION semantic.discovery_book_tag_cut_current(jsonb,jsonb);
CREATE FUNCTION semantic.discovery_book_tag_cut_changes(cut jsonb, tags jsonb) RETURNS integer
LANGUAGE sql STABLE STRICT AS $$
WITH deltas AS MATERIALIZED (
  SELECT r.revision-(cut->'revisions'->>r.lane)::bigint AS distance,r.changes
  FROM semantic.discovery_book_tag_revision r
), bounded AS MATERIALIZED (
  SELECT d.*
  FROM deltas d
  WHERE (SELECT count(distance)=8 AND min(distance)>=0 AND sum(distance)<=8
           AND bool_and(distance<=cardinality(changes)) FROM deltas)
)
-- A returned depth has checked every identity in its bounded suffix.
-- A missing row leaves the cut unproved.
SELECT (SELECT sum(distance)::integer FROM bounded)
WHERE EXISTS (
  SELECT FROM core.partition_coverage p WHERE p.singleton AND p.generation::text=cut->>'placement'
)
  AND jsonb_array_length(cut->'revisions')=8 AND (SELECT count(*)=8 FROM bounded)
  AND NOT EXISTS (
    SELECT FROM bounded b CROSS JOIN LATERAL unnest(b.changes[1:b.distance::integer]) changed(id)
    WHERE tags ? changed.id::text
  )
$$;

-- migrate:down
DROP FUNCTION semantic.discovery_book_tag_cut_changes(jsonb,jsonb);
CREATE FUNCTION semantic.discovery_book_tag_cut_current(cut jsonb, tags jsonb) RETURNS boolean
LANGUAGE sql STABLE STRICT AS $$
WITH deltas AS MATERIALIZED (
  SELECT r.revision-(cut->'revisions'->>r.lane)::bigint AS distance,r.changes
  FROM semantic.discovery_book_tag_revision r
), bounded AS MATERIALIZED (
  SELECT d.*
  FROM deltas d
  WHERE (SELECT count(distance)=8 AND min(distance)>=0 AND sum(distance)<=8
           AND bool_and(distance<=cardinality(changes)) FROM deltas)
)
SELECT EXISTS (
  SELECT FROM core.partition_coverage p WHERE p.singleton AND p.generation::text=cut->>'placement'
)
  AND jsonb_array_length(cut->'revisions')=8 AND (SELECT count(*)=8 FROM bounded)
  AND NOT EXISTS (
    SELECT FROM bounded b CROSS JOIN LATERAL unnest(b.changes[1:b.distance::integer]) changed(id)
    WHERE tags ? changed.id::text
  )
$$;
