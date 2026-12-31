-- Pin the first owner's clock until every witness has drained. Never keep
-- this row locked while collecting objects or issuing route commands.
WITH held AS (
  INSERT INTO content.retention_pass AS p (family, cutoff) VALUES (:family::text, :cutoff::timestamptz)
  ON CONFLICT (family) DO UPDATE SET cutoff = COALESCE(p.cutoff, EXCLUDED.cutoff)
  RETURNING version::text AS version,
            to_char(cutoff AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS cutoff,
            frontier
)
SELECT version, cutoff, frontier FROM held LIMIT 1;
