-- unbound: at most 13 Global per-account stage claims, 13 sharded increments and 16 expired keys.
WITH claims AS MATERIALIZED (
    SELECT * FROM unnest(:claims::text[], :stages::text[], :buckets::integer[]) AS c(claim, stage, bucket)
), added AS (
    INSERT INTO launcher.game_metric_claim (claim, day)
    SELECT claim, :day::text::date FROM claims ORDER BY claim
    ON CONFLICT DO NOTHING
    RETURNING claim
), expired AS (
    SELECT claim FROM launcher.game_metric_claim
    WHERE day < :day::text::date - 1 AND EXISTS (SELECT 1 FROM added)
    ORDER BY day, claim LIMIT 16 FOR UPDATE SKIP LOCKED
), removed AS (
    DELETE FROM launcher.game_metric_claim c USING expired e WHERE c.claim = e.claim
), counted AS (
    INSERT INTO launcher.game_metric_count AS m (subject_id, package_id, release_id, platform, arch, day, stage, bucket, accounts)
    SELECT :subject_id::uuid, :package_id::text, :release_id::text, :platform::text, :arch::text,
           :day::text::date, stage, bucket, 1
    FROM claims JOIN added USING (claim)
    ORDER BY stage, bucket
    ON CONFLICT (subject_id, package_id, release_id, platform, arch, day, stage, bucket)
    DO UPDATE SET accounts = m.accounts + 1
    RETURNING stage
)
SELECT EXISTS (SELECT 1 FROM counted) AS changed;
