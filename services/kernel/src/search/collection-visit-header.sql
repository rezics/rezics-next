-- One active generation per exact commitment. A cursor cannot claim its successor.
SELECT episode, version::text AS version, complete, checkpoint, reader, watermark,
       result_count AS count, charged_bytes AS bytes,
       expires_at <= clock_timestamp() AS expired
FROM search.collection_visit
WHERE partition_no=0 AND binding=:binding::bytea AND NOT retired
  AND (:episode::nullable(uuid) IS NULL OR episode=:episode)
LIMIT 1;
