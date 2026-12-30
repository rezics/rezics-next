WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id, :after_id::nullable(uuid) AS after_id
)
SELECT session_id AS id FROM library.progress_session, input
WHERE progress_session.route=input.route AND progress_session.account_id=input.account_id
  AND session_id>COALESCE(input.after_id, '00000000-0000-0000-0000-000000000000'::uuid)
ORDER BY session_id LIMIT 1;
