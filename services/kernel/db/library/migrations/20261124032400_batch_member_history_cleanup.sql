-- migrate:up
CREATE FUNCTION library.erase_deleted_collection_member_history() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A transferred member may have history under multiple Collections. Each
  -- affected history head follows the rows actually removed by this statement.
  WITH removed AS (
    DELETE FROM library.collection_structure_history h USING deleted_members m
    WHERE (h.route,h.member_id)=(m.route,m.member_id)
    RETURNING h.route,h.collection_id
  )
  UPDATE library.collection_structure_history_head h SET has_pruned_gaps=true
  FROM (SELECT DISTINCT route,collection_id FROM removed) r
  WHERE (h.route,h.collection_id)=(r.route,r.collection_id) AND NOT h.has_pruned_gaps;
  RETURN NULL;
END;
$$;
DROP TRIGGER collection_member_structure_history_cleanup ON library.collection_member;
CREATE TRIGGER collection_member_structure_history_cleanup AFTER DELETE ON library.collection_member
REFERENCING OLD TABLE AS deleted_members FOR EACH STATEMENT
EXECUTE FUNCTION library.erase_deleted_collection_member_history();

-- migrate:down
DROP TRIGGER collection_member_structure_history_cleanup ON library.collection_member;
CREATE TRIGGER collection_member_structure_history_cleanup AFTER DELETE ON library.collection_member
FOR EACH ROW EXECUTE FUNCTION library.erase_collection_structure_member_history();
DROP FUNCTION library.erase_deleted_collection_member_history();
