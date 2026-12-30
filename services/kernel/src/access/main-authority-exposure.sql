-- unbound: one Global opening plus two exact grant keys. A revocation
-- changes the locked range. The Global partition fence orders a concurrent
-- denial insert even for a previously absent key.
WITH opening AS MATERIALIZED (
  SELECT valid FROM access.exposure_opening
  WHERE route = 0 AND "group" = 'reading_progress' AND valid @> statement_timestamp()
  LIMIT 1 FOR SHARE NOWAIT
), grants AS MATERIALIZED (
  -- Use the same ordered range companion as the native self check.
  -- Non-overlap leaves only the last interval starting at or before T.
  SELECT k.action, candidate.valid
  FROM (VALUES ('gate:reading_progress'), ('gate:any')) k(action)
  CROSS JOIN LATERAL (
    SELECT g.valid FROM access.resource_grant g
    WHERE g.route = 0 AND g.resource_id = '00000000-0000-8000-8000-000000000000'
      AND g.subject_kind = 'identity' AND g.subject_id = :account_id::uuid AND g.subject_role = ''
      AND g.action = k.action AND g.valid <= tstzrange(statement_timestamp(), NULL, '[)')
    ORDER BY g.valid DESC LIMIT 1 FOR SHARE OF g NOWAIT
  ) candidate
)
SELECT EXISTS (SELECT FROM opening WHERE valid @> clock_timestamp())
    OR EXISTS (
      SELECT FROM grants g WHERE g.valid @> clock_timestamp()
      AND (SELECT 1 FROM access.resource_denial d
           WHERE d.route = 0 AND d.resource_id = '00000000-0000-8000-8000-000000000000'
             AND d.subject_id = :account_id AND d.subject_role = '' AND d.action = g.action
             AND d.valid @> statement_timestamp() LIMIT 1) IS NULL
    ) AS allowed;
