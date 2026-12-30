-- Commands hold the account erasure fence. The bounded slots also enforce capacity in storage.
WITH proposed AS (
  SELECT :selection::jsonb AS selection
), changed AS (
  INSERT INTO content.discussion_view
    (route, account_id, view_id, slot, name, realm_id, board_id, selection, revision)
  SELECT :route::integer, :owner::uuid, :view_id::uuid, available.slot_no, :name::text, :realm_id::uuid,
         :board_id::uuid, proposed.selection, 1
  FROM generate_series(1, 20) AS available(slot_no)
  CROSS JOIN proposed
  WHERE :expected::integer = 0 AND NOT EXISTS (
    SELECT 1 FROM content.discussion_view taken
    WHERE taken.route = :route::integer AND taken.account_id = :owner::uuid AND NOT taken.trashed AND taken.slot = available.slot_no
  )
  ORDER BY available.slot_no LIMIT 1
  ON CONFLICT DO NOTHING
  RETURNING revision
), replaced AS (
  UPDATE content.discussion_view SET name = :name::text, board_id = :board_id::uuid,
         selection = (SELECT selection FROM proposed),
         revision = revision + 1, enrolled_at = NULL
  WHERE route = :route::integer AND account_id = :owner::uuid AND view_id = :view_id::uuid
    AND realm_id = :realm_id::uuid AND NOT trashed AND revision = :expected::integer
  RETURNING revision
)
SELECT revision FROM changed UNION ALL SELECT revision FROM replaced LIMIT 1;
