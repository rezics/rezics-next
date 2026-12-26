-- migrate:up
-- The Source cut's foreign-key checks must remain point reads at expiry.
CREATE INDEX public_filter_population_start_cut ON semantic.public_filter_population_start (partition_no,bootstrap);
CREATE INDEX subject_source_preparation_cut ON semantic.subject_source_preparation_v1 (partition_no,bootstrap);

-- migrate:down
DROP INDEX semantic.subject_source_preparation_cut;
DROP INDEX semantic.public_filter_population_start_cut;
