-- One owner lock covers both modes. Preserve only queued victims for History.
UPDATE library.members_preparation AS h
SET state = 'retired', ordered_reader = NULL, lease_id = NULL, lease_until = NULL
FROM unnest(:collections::uuid[], :episodes::uuid[]) AS victim(collection_id, episode_id)
WHERE h.route = :route::integer AND h.owner_account_id = :owner_account_id::uuid
  AND h.collection_id = victim.collection_id AND h.episode_id = victim.episode_id AND h.state = 'live'
RETURNING h.mode, h.collection_id AS "collectionId", h.episode_id AS "episodeId";
