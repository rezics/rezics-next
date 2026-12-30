-- A worker that lost its lease must never skip or unwind a newer prefix.
WITH written AS (
  UPDATE commerce.erasure_progress p
  SET role_generation = d.generation, role_partition = :next_partition::integer,
      restricted_role = p.restricted_role OR :restricted::boolean,
      had_data = p.had_data OR :applicable::boolean
  FROM core.history_family_domain d
  WHERE d.singleton AND d.generation = :generation::text::bigint
    AND p.route = :route::integer AND p.account_id = :account_id::uuid AND p.phase IN ('pending','retained')
    AND (CASE WHEN p.role_generation = d.generation THEN p.role_partition ELSE 0 END) = :first::integer
  RETURNING p.account_id AS id
)
SELECT EXISTS(SELECT FROM written) AS applied LIMIT 1;
