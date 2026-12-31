-- unbound: seek one due locator across Board routes before checking its home
WITH due AS MATERIALIZED (
  SELECT route, board_id, signal_id, assessment_due_at
  FROM content.publication_frequency_signal
  WHERE assessment_due_at <= LEAST(statement_timestamp(), :through::text::timestamptz)
    AND (assessment_due_at, route, board_id, signal_id) >
        (:due_at::text::timestamptz, :route::integer, :board_id::uuid, :signal_id::uuid)
  ORDER BY assessment_due_at, route, board_id, signal_id
  LIMIT 1
)
SELECT d.route, d.board_id, d.signal_id, d.assessment_due_at::text AS due_at,
       LEAST(statement_timestamp(), :through::text::timestamptz)::text AS through,
       p.write_state = 'active' AND p.moved_to IS NULL AS writable
FROM due d LEFT JOIN core.partition p ON p.partition_no = (d.route >> 4)
LIMIT 1;
