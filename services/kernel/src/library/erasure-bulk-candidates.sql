-- Only the destination, command receipt and immutable source binding leave this read.
WITH page AS MATERIALIZED (
  SELECT t.route,t.operation_id,t.account_id,t.ordinal,t.source_digest,t.target_kind,
    t.target->>'collectionId' AS collection_id,t.receipt
  FROM library.bulk_target t
  WHERE t.route=:route::integer AND t.account_id=:account_id::uuid
    AND (t.operation_id,t.ordinal) > (:after_operation::uuid,:after_ordinal::bigint)
  ORDER BY t.operation_id,t.ordinal LIMIT 100
)
SELECT p.operation_id::text AS "operationId",p.ordinal::text AS ordinal,p.source_digest AS "sourceDigest",
  p.collection_id AS "collectionId",p.receipt
FROM page p JOIN library.bulk_operation o ON (o.route,o.account_id,o.operation_id,o.source_digest)=
  (p.route,p.account_id,p.operation_id,p.source_digest)
WHERE ((o.request->>'action'='add_to_collection' AND p.target_kind='subject')
  OR (o.request->>'action'='remove_from_collection' AND p.target_kind='occurrence'))
  AND o.request->>'collectionId'=p.collection_id AND octet_length(p.receipt::text)<=2048
ORDER BY p.operation_id,p.ordinal;
