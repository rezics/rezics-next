WITH input AS NOT MATERIALIZED (
  SELECT k.route, k.board_id
  FROM jsonb_to_recordset(:keys::jsonb) AS k(route integer, board_id uuid)
)
SELECT input.board_id,
       board.security_revision::text AS board_security_revision,
       board.visibility AS board_visibility,
       board.realm_id,
       COALESCE(frontier.generation, 0)::text AS board_generation
FROM input
CROSS JOIN LATERAL (
  SELECT b.security_revision, b.visibility, b.realm_id
  FROM content.publication_policy b
  WHERE b.route = input.route AND b.board_id = input.board_id
  LIMIT 1
) AS board
LEFT JOIN LATERAL (
  SELECT f.generation
  FROM content.conversation_activity_board_frontier f
  WHERE f.route = input.route AND f.board_id = input.board_id
  LIMIT 1
) AS frontier ON true;
