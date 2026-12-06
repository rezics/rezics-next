-- migrate:up
ALTER TABLE search.discovery_book_view
  ADD COLUMN privacy_baseline_root text,
  ADD COLUMN privacy_baseline_clock uuid,
  ADD COLUMN privacy_baseline_continuity bigint,
  ADD COLUMN privacy_baseline_epochs integer[],
  ADD COLUMN privacy_baseline_positions bigint[],
  ADD CONSTRAINT discovery_book_view_privacy_baseline_check CHECK (
    num_nonnulls(privacy_baseline_root,privacy_baseline_clock,privacy_baseline_continuity,
      privacy_baseline_epochs,privacy_baseline_positions)=0
    OR (num_nonnulls(privacy_baseline_root,privacy_baseline_clock,privacy_baseline_continuity,
          privacy_baseline_epochs,privacy_baseline_positions)=5
      AND array_dims(privacy_baseline_epochs) IS NOT DISTINCT FROM '[1:4096]'
      AND array_dims(privacy_baseline_positions) IS NOT DISTINCT FROM '[1:4096]'
      AND array_position(privacy_baseline_epochs,NULL) IS NULL
      AND array_position(privacy_baseline_positions,NULL) IS NULL)
  );

-- Only new originals have a clock from birth. A retained preparation from
-- before this migration keeps the original per-home read and its work budget.
ALTER TABLE search.public_filter_coverage_preparation
  ADD COLUMN legacy_population_clock boolean NOT NULL DEFAULT false;
ALTER TABLE search.public_filter_coverage_preparation
  ALTER COLUMN legacy_population_clock SET DEFAULT true;

-- The existing per-row loss trigger advances this clock when a baseline is deleted.
CREATE TRIGGER public_filter_legacy_population_clock_pin AFTER INSERT ON search.public_filter_coverage_preparation
  FOR EACH ROW WHEN (NEW.legacy_population_clock AND NEW.ack_protocol=0 AND NEW.population_protocol=1)
  EXECUTE FUNCTION search.begin_public_filter_ack_clock();

CREATE FUNCTION search.lose_public_filter_ack_baselines() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE search.public_filter_ack_home_clock SET continuity=continuity+1,revision=revision+1
  WHERE (first_home,width)=(0,4096);
  RETURN NULL;
END $$;

CREATE TRIGGER public_filter_ack_baseline_truncate AFTER TRUNCATE ON search.public_filter_coverage_baseline
  FOR EACH STATEMENT EXECUTE FUNCTION search.lose_public_filter_ack_baselines();

-- The publisher supplies the exact original root it has already qualified.
CREATE FUNCTION search.discovery_book_privacy_baseline(reg text, origin uuid, enrollment_root text)
RETURNS TABLE(root text, incarnation uuid, continuity bigint, epochs integer[], positions bigint[])
LANGUAGE sql STABLE ROWS 1 AS $$
  SELECT c.root,clock.incarnation,clock.continuity,
    array_agg(b.source_epoch ORDER BY b.source_home),array_agg(b.source_position ORDER BY b.source_home)
  FROM search.public_filter_coverage_preparation c
  JOIN search.public_filter_ack_home_clock clock ON (clock.partition_no,clock.registration,clock.bootstrap)=
    (c.partition_no,c.registration,c.bootstrap) AND (clock.first_home,clock.width)=(0,4096)
  JOIN search.public_filter_coverage_baseline b ON (b.partition_no,b.registration,b.bootstrap)=
    (c.partition_no,c.registration,c.bootstrap)
  WHERE (c.partition_no,c.registration,c.bootstrap,c.root)=(0,reg,origin,enrollment_root)
    AND c.legacy_population_clock AND c.after_home=4096
    AND c.ack_protocol=0 AND c.population_protocol=1 AND NOT c.ack_retired
  GROUP BY c.root,clock.incarnation,clock.continuity
  HAVING count(*)=4096 AND bool_and(b.source_home<>4095 OR b.root=c.root)
$$;

-- migrate:down
DROP FUNCTION search.discovery_book_privacy_baseline(text,uuid,text);
DROP TRIGGER public_filter_ack_baseline_truncate ON search.public_filter_coverage_baseline;
DROP FUNCTION search.lose_public_filter_ack_baselines();
DROP TRIGGER public_filter_legacy_population_clock_pin ON search.public_filter_coverage_preparation;
ALTER TABLE search.public_filter_coverage_preparation DROP COLUMN legacy_population_clock;
ALTER TABLE search.discovery_book_view DROP CONSTRAINT discovery_book_view_privacy_baseline_check,
  DROP COLUMN privacy_baseline_root, DROP COLUMN privacy_baseline_clock, DROP COLUMN privacy_baseline_continuity,
  DROP COLUMN privacy_baseline_epochs, DROP COLUMN privacy_baseline_positions;
