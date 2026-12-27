-- migrate:up
-- A facet build observes a registered Source population. It has no Search
-- hit projection, physical exhaustion assertion or publication capability.
ALTER TABLE search.public_filter_prepared
  DROP CONSTRAINT public_filter_prepared_segment_state_check,
  ADD CONSTRAINT public_filter_prepared_segment_state_check
    CHECK (segment_state IN ('legacy','building','complete','erasing','facet')),
  ADD CONSTRAINT public_filter_prepared_facet_shape
    CHECK (segment_state <> 'facet' OR (raw_count=0 AND output_count=0 AND NOT raw_exhausted
      AND source_cursor IS NULL AND population_job IS NULL AND NOT population_verified
      AND verified_raw=0 AND verified_output=0));

-- migrate:down
-- Retire retained facet observations through ordinary custody before rollback.
ALTER TABLE search.public_filter_prepared
  DROP CONSTRAINT public_filter_prepared_facet_shape,
  DROP CONSTRAINT public_filter_prepared_segment_state_check,
  ADD CONSTRAINT public_filter_prepared_segment_state_check
    CHECK (segment_state IN ('legacy','building','complete','erasing'));
