-- migrate:up
ALTER TABLE semantic.search_selected
  ADD COLUMN content_xid xid8 NOT NULL DEFAULT pg_current_xact_id();
ALTER TABLE semantic.search_selected ALTER COLUMN content_xid DROP DEFAULT;

CREATE FUNCTION semantic.stamp_search_selected_content() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.content_xid := pg_current_xact_id();
  RETURN NEW;
END;
$$;

CREATE TRIGGER search_selected_content_xid
BEFORE INSERT OR UPDATE ON semantic.search_selected
FOR EACH ROW EXECUTE FUNCTION semantic.stamp_search_selected_content();

-- The title home counter covers facts, term heads, provenance and disclosure inputs.
-- Read only the bounded selected keys and their row writers, without locking an extra
-- home or detoasting candidate bodies. A new predicate input changes this witness.
CREATE FUNCTION semantic.book_candidate_content_basis(
  routes integer[], subjects uuid[], properties text[], property_limit integer,
  observed_selection jsonb DEFAULT NULL
) RETURNS text LANGUAGE sql STABLE AS $$
  WITH wanted AS MATERIALIZED (
    SELECT route, id FROM unnest(routes, subjects) AS input(route, id)
  ), homes AS MATERIALIZED (
    SELECT DISTINCT route / 16 AS partition_no FROM wanted
  ), current_homes AS (
    SELECT p.partition_no, p.epoch, title.revision, title.writer_xid::text AS writer
    FROM homes
    JOIN core.partition p USING (partition_no)
    JOIN semantic.title_input_home_revision title USING (partition_no)
    WHERE p.write_state = 'active'
  ), selected AS (
    SELECT wanted.route, wanted.id, property.id AS property, selection.slot_id, selection.candidate_id,
           selection.content_xid::text AS writer
    FROM wanted CROSS JOIN unnest(properties) AS property(id)
    CROSS JOIN LATERAL (
      SELECT s.slot_id, s.candidate_id, s.content_xid
      FROM semantic.search_selected s
      WHERE (s.route, s.subject_id, s.property) = (wanted.route, wanted.id, property.id)
        AND s.active AND s.relation IS FALSE
      ORDER BY s.slot_id, s.candidate_id LIMIT property_limit
    ) selection
  ), store AS (
    SELECT core.subject_retention_store_v1() || '/' || restore_generation::text AS lineage
    FROM dbos.workflow_writer_fence_domain WHERE singleton
  )
  SELECT encode(sha256(convert_to(jsonb_build_array(
    store.lineage,
    (SELECT jsonb_agg(to_jsonb(h) ORDER BY partition_no) FROM current_homes h),
    COALESCE(observed_selection, (
      SELECT COALESCE(jsonb_agg(
        jsonb_build_array(route, id, property, slot_id, candidate_id, writer)
        ORDER BY route, id, property COLLATE "C", slot_id, candidate_id
      ), '[]'::jsonb) FROM selected
    ))
  )::text, 'UTF8')), 'hex')
  FROM store
  WHERE store.lineage IS NOT NULL
    AND (SELECT count(*) FROM current_homes) = (SELECT count(*) FROM homes)
$$;

-- migrate:down
DROP FUNCTION semantic.book_candidate_content_basis(integer[], uuid[], text[], integer, jsonb);
DROP TRIGGER search_selected_content_xid ON semantic.search_selected;
DROP FUNCTION semantic.stamp_search_selected_content();
ALTER TABLE semantic.search_selected DROP COLUMN content_xid;
