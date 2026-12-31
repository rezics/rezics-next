WITH updated AS (
  UPDATE rating.erasure_dispatch
  SET phase=:phase::text,population_index=:population_index::integer,
      delivery=NULLIF(:delivery::jsonb,'null'::jsonb),
      delivery_at=NULLIF(:delivery_at::text,'')::timestamptz,due=statement_timestamp()
  WHERE route=:route::integer AND voter_id=:voter_id::uuid
    AND dispatch_id=:dispatch_id::uuid AND turn=:turn::text::bigint
  RETURNING true AS advanced
)
SELECT advanced FROM updated LIMIT 1;
