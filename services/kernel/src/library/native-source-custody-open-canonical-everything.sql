WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :capture_id::uuid AS capture_id
), prior AS MATERIALIZED (
  SELECT c.* FROM library.native_source_capture c, input i
  WHERE (c.route,c.capture_id)=(i.route,i.capture_id) FOR UPDATE OF c
), opened AS (
  INSERT INTO library.native_source_capture
    (route,capture_id,collection_id,account_id,incarnation,generation,scope,owner_epoch,receiving_epoch,effect_key,
     collection_fence,account_fence,driver)
  SELECT i.route,i.capture_id,:collection_id::uuid,:account_id::uuid,:incarnation::text,
         :generation::bigint,'private_builtin',:owner_epoch::integer,:receiving_epoch::bigint,:effect_key::text,
         :collection_fence::bigint,:account_fence::bigint,'member'
  FROM input i WHERE NOT EXISTS (SELECT 1 FROM prior)
  ON CONFLICT (route,capture_id) DO NOTHING RETURNING *
), selected AS (
  SELECT * FROM prior UNION ALL SELECT * FROM opened
)
SELECT route,capture_id AS "captureId",collection_id AS "collectionId",account_id AS "accountId",
incarnation,generation::text AS generation,scope,owner_epoch AS "ownerEpoch",receiving_epoch::text AS "receivingEpoch",effect_key AS "effectKey",
output_generation::text AS "outputGeneration",publication_transaction_id::text AS "publicationTransactionId",publication_position::text AS "publicationPosition",
collection_fence::text AS "collectionFence",account_fence::text AS "accountFence",
driver,after_key AS after,tie,session_id::text AS "sessionId",scanned::text AS scanned,version,complete FROM selected;
