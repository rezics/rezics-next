-- Use tuple addresses only inside this statement. The parent is locked by the retention command.
-- The ordered primary-key seek chooses the page; the delete visits only those locked tuples.
DELETE FROM library.collection_member AS victim
WHERE victim.ctid = ANY(ARRAY(
  SELECT child.ctid FROM library.collection_member AS child
  WHERE child.route = :route::integer AND child.collection_id = :collection_id::uuid
  ORDER BY child.member_id LIMIT 64 FOR UPDATE
))
RETURNING true AS removed;
