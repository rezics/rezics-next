SELECT target_id AS id, target_kind AS "targetKind", updated_at AS "savedAt", audience
FROM content.reaction
WHERE route = :route::integer AND actor_account_id = :account_id::uuid AND kind IN ('like','love')
  AND NOT EXISTS (
    SELECT FROM content.erasure_fence
    WHERE route = :route::integer AND account_id = :account_id::uuid AND closed_at IS NOT NULL
  );
