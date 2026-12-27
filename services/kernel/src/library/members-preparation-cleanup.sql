-- Core holds the partition and active account. The caller holds the quota row.
-- Recheck even retired work under the exact header lock before touching its children.
WITH target AS MATERIALIZED (
  SELECT h.route, h.owner_account_id, h.collection_id, h.episode_id, h.state
  FROM library.members_preparation AS h
  WHERE h.route = :route::integer AND h.owner_account_id = :owner_account_id::uuid
    AND h.collection_id = :collection_id::uuid AND h.episode_id = :episode_id::uuid
    AND h.mode = :mode::text
    AND (h.mode = 'queued' OR EXISTS (
      SELECT 1 FROM core.partition AS p
      WHERE p.partition_no = (h.route >> 4) AND p.write_state = 'active' AND p.epoch = :epoch::nullable(integer)
    ))
    AND (h.state = 'retired' OR (h.state = 'live' AND h.last_read_at <= :at::timestamptz - interval '24 hours'))
  FOR UPDATE OF h
),
retired AS (
  UPDATE library.members_preparation AS h
  SET state = 'retired', ordered_reader = NULL, lease_id = NULL, lease_until = NULL
  FROM target AS t
  WHERE h.route = t.route AND h.owner_account_id = t.owner_account_id
    AND h.collection_id = t.collection_id AND h.episode_id = t.episode_id AND t.state = 'live'
  RETURNING h.route, h.owner_account_id
),
debit AS (
  UPDATE library.members_preparation_owner AS o SET live_count = o.live_count - 1
  FROM retired AS r
  WHERE o.route = r.route AND o.owner_account_id = r.owner_account_id
  RETURNING true
)
SELECT EXISTS (SELECT 1 FROM debit) OR EXISTS (SELECT 1 FROM target WHERE state = 'retired') AS retired;
