-- Only matching personal actions and same-route destinations can use local disposal.
DELETE FROM library.bulk_target t USING library.bulk_operation o
WHERE t.route=:route::integer AND t.operation_id=:operation_id::uuid AND t.account_id=:account_id::uuid
  AND t.ordinal=ANY(:ordinals::bigint[]) AND t.target->>'kind'=t.target_kind
  AND t.receipt->'partition'=to_jsonb(t.route/16)
  AND t.receipt->>'digest'=encode(sha256(convert_to(t.source_digest||':'||t.target::text,'UTF8')),'hex')
  AND (o.route,o.operation_id,o.account_id,o.source_digest)=(t.route,t.operation_id,t.account_id,t.source_digest)
  AND (
    (o.request->>'action' IN ('set_status','remove_from_library') AND t.target_kind='subject'
      AND t.target->>'collectionId' IS NULL)
    OR (
      ((o.request->>'action'='add_to_collection' AND t.target_kind='subject')
        OR (o.request->>'action'='remove_from_collection' AND t.target_kind='occurrence'
          AND t.collection_id::text=o.request->>'collectionId'))
      AND o.request->>'collectionId'=t.target->>'collectionId'
    )
  )
RETURNING t.ordinal;
