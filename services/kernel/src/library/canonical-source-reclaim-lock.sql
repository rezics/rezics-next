-- Core already holds the active owner and home partition. Serialize with
-- Collection mutations, capture and identity plan installation at the parent.
SELECT c.source_generation::text AS generation, p.epoch,
       c.visibility='public' OR c.listing_ever_public OR EXISTS (
         SELECT 1 FROM library.collection_listing_history h
         WHERE (h.route,h.collection_id)=(c.route,c.collection_id)
       ) AS "retainNative",
       c.collection_id::text || ':' || extract(epoch FROM c.created_at)::text AS incarnation
FROM library.collection c JOIN core.partition p ON p.partition_no=(c.route >> 4)
WHERE (c.route,c.collection_id,c.curator_account_id)=(:route::integer,:collection_id::uuid,:account_id::uuid)
  AND c.state='active' AND c.membership_kind='curated' AND c.builtin_kind IS NULL
  AND p.write_state='active' AND p.moved_to IS NULL
  AND NOT EXISTS (SELECT 1 FROM library.collection_source_output o
    WHERE (o.route,o.collection_id)=(c.route,c.collection_id))
LIMIT 1 FOR UPDATE OF c;
