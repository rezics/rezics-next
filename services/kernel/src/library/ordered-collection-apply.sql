-- The request holds the exact current header and the account quota lock. A lost
-- lease or duplicate output must roll back the entire write, including the insert.
WITH claimed AS MATERIALIZED (
  SELECT route, owner_account_id, collection_id, episode_id
  FROM library.members_preparation
  WHERE route = :route::integer AND owner_account_id = :owner_account_id::uuid
    AND collection_id = :collection_id::uuid AND episode_id = :episode_id::uuid
    AND mode = 'ordered' AND state = 'live' AND NOT complete
    AND lease_id = :lease::uuid AND lease_until > clock_timestamp()
    AND progress_version = :version::bigint
    AND checkpoint IS NOT DISTINCT FROM :after::nullable(text)
), inserted AS (
  INSERT INTO library.members_preparation_result
    (route, owner_account_id, collection_id, episode_id, subject_id, original_id, occurrence_id, order_key)
  SELECT c.route, c.owner_account_id, c.collection_id, c.episode_id,
         r.subject_id, r.original_id, r.occurrence_id, r.order_key
  FROM claimed AS c
  CROSS JOIN unnest(:subjects::uuid[], :originals::uuid[], :occurrences::uuid[], :keys::bytea[])
    AS r(subject_id, original_id, occurrence_id, order_key)
  ON CONFLICT DO NOTHING
  RETURNING subject_id
)
UPDATE library.members_preparation AS h
SET progress_version = h.progress_version + 1, result_count = h.result_count + cardinality(:subjects::uuid[]),
    checkpoint = :next::nullable(text), ordered_reader = :reader::nullable(text), ordered_watermark = :watermark::text,
    complete = :next::nullable(text) IS NULL, source_exhausted = :next::nullable(text) IS NULL,
    lease_id = NULL, lease_until = NULL
FROM claimed AS c
WHERE h.route = c.route AND h.owner_account_id = c.owner_account_id
  AND h.collection_id = c.collection_id AND h.episode_id = c.episode_id
  AND h.lease_until > clock_timestamp()
  AND (SELECT count(*) FROM inserted) = cardinality(:subjects::uuid[]);
