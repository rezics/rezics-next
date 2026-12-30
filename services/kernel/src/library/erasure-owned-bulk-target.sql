-- Read the raw owner window before checking dispositions. A blocked remote copy
-- keeps its locator and cannot force a scan through all later targets.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id, :settled::jsonb AS settled,
    :after_operation::uuid AS after_operation, :after_ordinal::bigint AS after_ordinal
), settled AS MATERIALIZED (
  SELECT operation_id,ordinal FROM input,
    jsonb_to_recordset(input.settled) AS disposition(operation_id uuid, ordinal bigint)
), page AS MATERIALIZED (
  SELECT t.operation_id, t.ordinal, t.target_kind, t.target->>'collectionId' AS collection_id, t.source_digest
  FROM library.bulk_target t CROSS JOIN input i
  WHERE t.route=i.route AND t.account_id=i.account_id
    AND (t.operation_id,t.ordinal) > (i.after_operation,i.after_ordinal)
  ORDER BY t.operation_id,t.ordinal LIMIT 100 FOR UPDATE OF t
), removed AS (
  DELETE FROM library.bulk_target t USING page p, input i, library.bulk_operation o
  WHERE t.route=i.route AND t.account_id=i.account_id AND (t.operation_id,t.ordinal)=(p.operation_id,p.ordinal)
    AND (o.route,o.account_id,o.operation_id,o.source_digest)=(i.route,i.account_id,p.operation_id,p.source_digest)
    AND (
      (o.request->>'action' IN ('set_status','remove_from_library')
        AND p.target_kind='subject' AND p.collection_id IS NULL)
      OR (
        ((o.request->>'action'='add_to_collection' AND p.target_kind='subject')
          OR (o.request->>'action'='remove_from_collection' AND p.target_kind='occurrence'))
        AND o.request->>'collectionId'=p.collection_id
        AND (
          CASE WHEN p.collection_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
            THEN get_byte(uuid_send(p.collection_id::uuid),10)*256+get_byte(uuid_send(p.collection_id::uuid),11)=i.route
            ELSE false END
          OR EXISTS (SELECT 1 FROM settled s WHERE (s.operation_id,s.ordinal)=(p.operation_id,p.ordinal))
        )
      )
    )
  RETURNING t.operation_id,t.ordinal
)
SELECT p.operation_id::text AS "operationId",p.ordinal::text AS ordinal,r.operation_id IS NOT NULL AS removed
FROM page p LEFT JOIN removed r USING (operation_id,ordinal)
ORDER BY p.operation_id,p.ordinal;
