WITH saved AS (
  UPDATE rating.erasure_page
  SET role_generation=:generation::text::bigint, role_partition=:next_partition::integer,
      role_due=CASE WHEN :finished::boolean THEN NULL ELSE statement_timestamp() END,
      had_votes=had_votes OR :applicable::boolean
  WHERE route=:route::integer AND voter_id=:voter_id::uuid AND page_id=:page_id::uuid
    AND terminal AND dispatch_turn=:turn::text::bigint
  RETURNING 1
)
SELECT EXISTS(SELECT FROM saved) AS applied LIMIT 1;
