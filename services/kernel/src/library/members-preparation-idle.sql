WITH args AS NOT MATERIALIZED (
  SELECT :after_at::text::timestamptz AS at, :after_route::integer AS route, :after_owner::uuid AS owner_id,
         :after_collection::uuid AS collection_id, :after_episode::uuid AS episode_id
),
live AS (
  SELECT h.last_read_at, h.route, h.owner_account_id, h.collection_id, h.episode_id
  FROM library.members_preparation AS h, args
  WHERE h.mode = 'queued' AND h.state = 'live' AND h.last_read_at <= :cutoff::timestamptz - interval '24 hours'
    AND (h.last_read_at, h.route, h.owner_account_id, h.collection_id, h.episode_id)
      > (args.at, args.route, args.owner_id, args.collection_id, args.episode_id)
  ORDER BY h.last_read_at, h.route, h.owner_account_id, h.collection_id, h.episode_id
  LIMIT 9
),
retired AS (
  SELECT h.last_read_at, h.route, h.owner_account_id, h.collection_id, h.episode_id
  FROM library.members_preparation AS h, args
  WHERE h.mode = 'queued' AND h.state = 'retired'
    AND (h.last_read_at, h.route, h.owner_account_id, h.collection_id, h.episode_id)
      > (args.at, args.route, args.owner_id, args.collection_id, args.episode_id)
  ORDER BY h.last_read_at, h.route, h.owner_account_id, h.collection_id, h.episode_id
  LIMIT 9
)
SELECT route, owner_account_id AS "ownerAccountId", collection_id AS "collectionId", episode_id AS "episodeId",
       last_read_at::text AS "lastReadAt"
FROM (SELECT * FROM live UNION ALL SELECT * FROM retired) AS candidates
ORDER BY last_read_at, route, owner_account_id, collection_id, episode_id LIMIT 9;
