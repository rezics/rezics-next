WITH input AS NOT MATERIALIZED (SELECT :time::timestamptz AS time)
UPDATE library.collection
SET state = 'active', deleted_at = NULL, purge_after = NULL, deletion_id = NULL, revision = revision + 1,
    source_generation = source_generation + 1,
    updated_at = input.time, transaction_id = :transaction_id
FROM input
WHERE route = :route AND collection_id = :id AND state = 'deleted' AND revision = :revision
  AND deleted_at IS NOT NULL AND deletion_id = :deletion_id
  AND input.time >= deleted_at AND core.consume_trash(route, curator_account_id, 'library_collection', collection_id::text, deletion_id, input.time)
RETURNING collection_id AS id, curator_account_id AS "curatorAccountId", title, description, visibility, capabilities, presentation_kind AS "presentationKind", cover_media_id AS "coverMediaId", state,
          revision, member_count AS "memberCount", order_epoch AS "orderEpoch",
          membership_kind AS "membershipKind", builtin_kind AS "builtinKind", (rule_filter IS NOT NULL OR rule_geo IS NOT NULL) AS "hasSavedRule",
          created_at::text AS "createdAt", updated_at::text AS "updatedAt";
