WITH basis AS MATERIALIZED (
  SELECT key::integer AS home, (value ->> 0)::integer AS epoch, (value ->> 1)::numeric AS generation
  FROM jsonb_each(:identity_basis::jsonb)
)
SELECT CASE
  WHEN bool_or(state.epoch IS DISTINCT FROM basis.epoch OR state.generation IS DISTINCT FROM basis.generation)
    THEN 'changed'
  WHEN bool_or(state.write_state IS DISTINCT FROM 'active') THEN 'unavailable'
  ELSE 'current'
END AS state
FROM basis LEFT JOIN semantic.identity_home AS state ON state.partition_no = basis.home;
