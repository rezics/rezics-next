SELECT collection_id AS id, curator_account_id AS "curatorAccountId", title, description, visibility, capabilities, presentation_kind AS "presentationKind", cover_media_id AS "coverMediaId", state,
       revision, member_count AS "memberCount", order_epoch AS "orderEpoch",
       membership_kind AS "membershipKind", builtin_kind AS "builtinKind", (rule_filter IS NOT NULL OR rule_geo IS NOT NULL) AS "hasSavedRule",
       created_at::text AS "createdAt", updated_at::text AS "updatedAt"
FROM library.collection
WHERE route = :route AND collection_id = :id;
