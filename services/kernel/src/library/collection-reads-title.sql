-- One contiguous prefix range. The exclusive upper sentinel is longer than
-- any indexed key, even when the prefix ends in the highest Unicode scalar.
WITH args AS NOT MATERIALIZED (
  SELECT lower(normalize(:prefix::text, NFKC)) COLLATE "C" AS prefix,
         left(lower(normalize(:after_title::text, NFKC)), 600) COLLATE "C" AS after_key
)
SELECT collection.collection_id AS id, collection.curator_account_id AS "curatorAccountId", collection.title,
           collection.description, collection.visibility, collection.capabilities, collection.presentation_kind AS "presentationKind",
           collection.cover_media_id AS "coverMediaId", collection.source_generation::text AS "sourceGeneration", collection.membership_kind AS "membershipKind", collection.builtin_kind AS "builtinKind", collection.revision, collection.member_count AS "memberCount", collection.order_epoch AS "orderEpoch",
           collection.created_at::text AS "createdAt", collection.updated_at::text AS "updatedAt"
FROM library.collection AS collection CROSS JOIN args
WHERE collection.route = :route::integer
  AND collection.curator_account_id = :curator_account_id::uuid
  AND collection.state = 'active' AND collection.builtin_kind IS NULL
  AND (NOT :destinations::boolean OR collection.membership_kind = 'curated')
  AND (left(lower(normalize(collection.title, NFKC)), 600) COLLATE "C", collection.collection_id)
      > (CASE WHEN :has_cursor::boolean THEN args.after_key ELSE args.prefix END, :after_id::uuid)
  AND left(lower(normalize(collection.title, NFKC)), 600) COLLATE "C" < args.prefix || repeat(chr(1114111), 601)
ORDER BY left(lower(normalize(collection.title, NFKC)), 600) COLLATE "C", collection.collection_id
LIMIT :limit::integer;
