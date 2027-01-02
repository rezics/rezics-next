-- migrate:up
-- Index only an adopted request's own PIT, independently of the original
-- registration. The worker rechecks its exact Source cut and Search ownership.
ALTER TABLE search.public_filter_observation ADD COLUMN window_retry_after bigint;

CREATE FUNCTION search.discovery_window_prefix(encoded text) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
BEGIN
  -- Placeholder and unrelated encodings have no route. Keep the cast
  -- behind a procedural guard even when the planner inlines a constant.
  IF encoded IS NOT JSON ARRAY THEN RETURN NULL; END IF;
  RETURN substring(jsonb_path_query_first(encoded::jsonb,
    'strict $[1][*] ? (@[0] == "consumer")[1][1][*] ? (@[0] == "physicalTarget")[1][1]','{}'::jsonb,true)#>>'{}'
    FROM '^([a-z0-9][a-z0-9-]{0,47})(subjects|discovery)-g[1-9][0-9]*$');
END
$$;

CREATE INDEX discovery_window_due ON search.public_filter_observation
  (search.discovery_window_prefix(queried), greatest(expires_at,window_retry_after), observation)
  WHERE partition_no=0 AND consumer_bootstrap=observation
    AND prepared_build IS NULL AND prepared_rows IS NULL
    AND stock_rank_execution IS NULL AND book_rank_copy_cut IS NULL;

-- One candidate per acknowledged publication, independent of the number
-- of distinct registrations opened by its visitors and their cursors.
CREATE INDEX public_filter_mixed_receivers ON search.public_filter_coverage_home
  (partition_no,registration) INCLUDE (baseline_bootstrap)
  WHERE source_home=0 AND NOT behind AND acknowledged_baseline=baseline_bootstrap;

-- migrate:down
DROP INDEX search.public_filter_mixed_receivers;
DROP INDEX search.discovery_window_due;
DROP FUNCTION search.discovery_window_prefix(text);
ALTER TABLE search.public_filter_observation DROP COLUMN window_retry_after;
