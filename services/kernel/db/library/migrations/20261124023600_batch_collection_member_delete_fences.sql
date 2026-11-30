-- migrate:up
CREATE FUNCTION library.advance_deleted_collection_member_fences() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Each removed member contributes exactly one generation to its Collection and,
  -- while its parent has a curator, one to that account's export fence.
  WITH collections AS MATERIALIZED (
    SELECT route, collection_id, count(*) AS steps FROM deleted_members GROUP BY route, collection_id
  ), fences AS (
    SELECT route, 'collection'::text AS kind, collection_id AS owner_id, steps, NULL::uuid AS account_id
    FROM collections
    UNION ALL
    SELECT c.route, 'account', parent.curator_account_id, sum(c.steps)::bigint, parent.curator_account_id
    FROM collections c JOIN library.collection parent USING (route, collection_id)
    WHERE parent.curator_account_id IS NOT NULL
    GROUP BY c.route, parent.curator_account_id
  )
  INSERT INTO library.native_source_fence AS fence (route,kind,owner_id,generation,account_id)
  SELECT route,kind,owner_id,steps,account_id FROM fences ORDER BY route,kind,owner_id
  ON CONFLICT (route,kind,owner_id) DO UPDATE SET generation=fence.generation+EXCLUDED.generation;
  RETURN NULL;
END;
$$;
DROP TRIGGER export_owner_fence ON library.collection_member;
DROP TRIGGER native_source_writer ON library.collection_member;
CREATE TRIGGER export_owner_fence AFTER INSERT OR UPDATE ON library.collection_member
  FOR EACH ROW EXECUTE FUNCTION library.advance_export_collection_fence();
CREATE TRIGGER native_source_writer AFTER INSERT OR UPDATE ON library.collection_member
  FOR EACH ROW EXECUTE FUNCTION library.advance_native_source_fence();
CREATE TRIGGER deleted_member_fences AFTER DELETE ON library.collection_member
  REFERENCING OLD TABLE AS deleted_members FOR EACH STATEMENT EXECUTE FUNCTION library.advance_deleted_collection_member_fences();

-- migrate:down
DROP TRIGGER deleted_member_fences ON library.collection_member;
DROP FUNCTION library.advance_deleted_collection_member_fences();
DROP TRIGGER native_source_writer ON library.collection_member;
DROP TRIGGER export_owner_fence ON library.collection_member;
CREATE TRIGGER native_source_writer AFTER INSERT OR UPDATE OR DELETE ON library.collection_member
  FOR EACH ROW EXECUTE FUNCTION library.advance_native_source_fence();
CREATE TRIGGER export_owner_fence AFTER INSERT OR UPDATE OR DELETE ON library.collection_member
  FOR EACH ROW EXECUTE FUNCTION library.advance_export_collection_fence();
