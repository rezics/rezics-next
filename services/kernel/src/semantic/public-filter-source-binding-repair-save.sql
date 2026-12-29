WITH saved AS (
  INSERT INTO semantic.public_filter_repair_step
    (partition_no,bootstrap,execution,step,predecessor,state,complete,input_limit,receipt_protocol,repair_locator_digests)
  SELECT b.partition_no,b.bootstrap,:execution::text,:step::uuid,NULLIF(:predecessor::text, '')::uuid,:state::text,:complete::boolean,:input_limit::integer,1,:repair_locator_digests::bytea
  FROM semantic.public_filter_bootstrap b JOIN core.partition p ON p.partition_no = b.partition_no
  WHERE b.partition_no = 0 AND b.bootstrap = :bootstrap::uuid AND b.state = 'adopted'
    AND b.owner_epoch = p.epoch AND p.write_state = 'active'
  ON CONFLICT DO NOTHING
  RETURNING partition_no,bootstrap,step
), gaps AS (
  -- Record exclusions in the same transaction as the accepted Source page.
  -- Losing the predecessor race must never publish partial evidence.
  INSERT INTO semantic.public_filter_catalogue_gap(partition_no,bootstrap,input_key)
  SELECT s.partition_no,s.bootstrap,k FROM saved s CROSS JOIN unnest(:unindexed_keys::text[]) k
  ON CONFLICT DO NOTHING
)
SELECT step::text FROM saved;
