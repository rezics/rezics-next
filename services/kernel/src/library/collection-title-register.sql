-- Commit every reverse edge before sampling this range's names. An expired
-- claimant cannot reinsert interests after retirement. Replays preserve newer dirty marks.
WITH owned AS MATERIALIZED (
  SELECT h.build FROM library.collection_title_index h
  JOIN library.collection_title_publication p ON p.singleton AND p.epoch=h.publication
  WHERE (h.route,h.collection_id,h.build,h.version)=(:route::integer,:collection_id::uuid,:build::uuid,:version::text::bigint)
    AND h.publication=:epoch::uuid AND h.state IN ('pending','scan') AND h.due_at>clock_timestamp()
  FOR UPDATE OF h
), required AS MATERIALIZED (
  SELECT i.subject,h.build,i.terminal
  FROM owned h CROSS JOIN unnest(:subjects::uuid[], :terminals::uuid[]) i(subject,terminal)
), inserted AS (
  INSERT INTO library.collection_title_interest (subject,build,terminal)
  SELECT subject,build,terminal FROM required
  ON CONFLICT (subject,build) DO NOTHING
  RETURNING true
)
SELECT EXISTS(SELECT 1 FROM owned) AS owned,
       ((SELECT count(*) FROM inserted) + (SELECT count(*) FROM required r
         JOIN library.collection_title_interest i USING(subject,build,terminal)))::integer AS registered
LIMIT 1;
