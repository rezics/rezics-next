-- Both priority ranges use members_preparation_due. A separate clock-driven
-- rotation gives later owners a turn even when the oldest accounts stay fenced.
WITH expired AS MATERIALIZED (
  SELECT route, owner_account_id, collection_id, episode_id
  FROM library.members_preparation
  WHERE mode = 'ordered' AND state = 'live' AND last_read_at <= :cutoff::timestamptz - interval '24 hours'
  ORDER BY last_read_at, route, owner_account_id, collection_id, episode_id
  LIMIT 2
),
retired AS MATERIALIZED (
  SELECT route, owner_account_id, collection_id, episode_id
  FROM library.members_preparation
  WHERE mode = 'ordered' AND state = 'retired'
  ORDER BY last_read_at, route, owner_account_id, collection_id, episode_id
  LIMIT 2
),
-- Limit each seek before checking eligibility. Wrap around the first key
-- so a small digest still gets a turn when every older owner is fenced.
rotation AS MATERIALIZED (
  SELECT route, owner_account_id, collection_id, episode_id, state, last_read_at
  FROM (
    (SELECT route, owner_account_id, collection_id, episode_id, state, last_read_at,
            0 AS part, md5(episode_id::text) COLLATE "C" AS token
     FROM library.members_preparation
     WHERE mode = 'ordered' AND (md5(episode_id::text) COLLATE "C") >= :start::text
     ORDER BY token LIMIT 4)
    UNION ALL
    (SELECT route, owner_account_id, collection_id, episode_id, state, last_read_at,
            1 AS part, md5(episode_id::text) COLLATE "C" AS token
     FROM library.members_preparation
     WHERE mode = 'ordered' AND (md5(episode_id::text) COLLATE "C") < :start::text
     ORDER BY token LIMIT 4)
  ) AS ring
  ORDER BY part, token LIMIT 4
),
due AS MATERIALIZED (
  SELECT * FROM expired
  UNION SELECT * FROM retired
  UNION SELECT route, owner_account_id, collection_id, episode_id FROM rotation
  WHERE state = 'retired' OR last_read_at <= :cutoff::timestamptz - interval '24 hours'
)
SELECT d.route, d.owner_account_id AS "ownerAccountId", d.collection_id AS "collectionId", d.episode_id AS "episodeId",
       p.epoch
FROM due AS d
CROSS JOIN LATERAL (
  SELECT epoch FROM core.partition
  WHERE partition_no = (d.route >> 4) AND write_state = 'active'
  LIMIT 1
) AS p;
