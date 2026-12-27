-- The exact head and its complete read chain have passed retained disclosure in this snapshot.
SELECT body
FROM content.revision
WHERE route = :route::integer AND thread_id = :thread_id::uuid
  AND post_id = :post_id::uuid AND revision_id = :revision_id::uuid
  AND availability = 'available' AND body_sha256 = decode(:sha256::text, 'hex')
  AND octet_length(body) <= :maximum_bytes::integer
LIMIT 1;
