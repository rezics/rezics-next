-- Lock against terminalization before inserting even a first preference. The other
-- preference editor retains its independent version and all its existing values.
WITH owner AS MATERIALIZED (
  SELECT a.route, a.account_id
  FROM access.account a
  JOIN core.partition p ON p.partition_no = :partition::integer
  WHERE a.route = :route::integer AND a.account_id = :account_id::uuid
    AND a.kind = 'actor' AND a.state = 'active' AND NOT a.authn_fenced
    AND a.minimum_authn_epoch <= :authn_epoch::bigint
    AND p.write_state = 'active' AND p.moved_to IS NULL
  FOR SHARE OF p FOR UPDATE OF a
), changed AS (
  INSERT INTO access.account_preferences
    (route, account_id, spoiler_level, suitability, version, presence, presence_version)
  SELECT route, account_id, 0, 'blur', 0, :presence::jsonb, 1
  FROM owner
  WHERE :expected::bigint = 0 OR EXISTS (
    SELECT 1 FROM access.account_preferences
    WHERE route = :route::integer AND account_id = :account_id::uuid AND presence_version = :expected::bigint
  )
  ON CONFLICT (route, account_id) DO UPDATE
  SET presence = EXCLUDED.presence, presence_version = access.account_preferences.presence_version + 1
  WHERE access.account_preferences.presence_version = :expected::bigint
  RETURNING presence_version
)
SELECT EXISTS (SELECT 1 FROM owner) AS admitted, (SELECT presence_version::text FROM changed) AS version;
