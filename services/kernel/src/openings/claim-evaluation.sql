INSERT INTO openings.evaluation_schedule AS s (route, claimed_at)
SELECT 0, date_trunc('minute', statement_timestamp(), 'UTC')
FROM core.partition WHERE partition_no = 0 AND write_state = 'active' FOR SHARE
ON CONFLICT (route) DO UPDATE SET claimed_at = excluded.claimed_at
WHERE s.claimed_at < excluded.claimed_at;
