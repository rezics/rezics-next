-- A continuation only reads its exact seal, never a replacement or a build.
SELECT episode, version::text AS version, complete, checkpoint, reader, watermark,
       result_count AS count, charged_bytes AS bytes,
       expires_at <= clock_timestamp() AS expired
FROM search.collection_visit
WHERE partition_no=0 AND binding=:binding::bytea AND episode=:episode::uuid
  AND complete AND NOT retired;
