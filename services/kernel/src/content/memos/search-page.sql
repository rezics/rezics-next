-- Only candidate IDs admitted under both the key and text budgets can reach the literal comparison.
-- Keep the head and revision probes keyed even for a generic parameterized plan.
SELECT k.ordinal::integer AS ordinal, h.memo_id, h.version_id, h.created_at, h.deleted_at, h.pinned, h.tags,
       r.revision_id, r.created_at AS saved_at, r.excerpt
FROM unnest(:ids::uuid[]) WITH ORDINALITY AS k(memo_id,ordinal)
CROSS JOIN LATERAL (
    SELECT route, memo_id, head_revision_id, version_id, created_at, deleted_at, pinned, tags
    FROM content.knowledge_memo
    WHERE route=:route::integer AND owner_account_id=:owner::uuid AND memo_id=k.memo_id
      AND deleted_at IS NULL AND purge_started_at IS NULL
      AND (:pin::nullable(boolean) IS NULL OR pinned=:pin::nullable(boolean))
      AND (:term::nullable(text) IS NULL OR strpos(folded_text,:term::nullable(text))>0)
    LIMIT 1
) h
CROSS JOIN LATERAL (
    SELECT revision_id,created_at,excerpt FROM content.knowledge_memo_revision
    WHERE route=h.route AND memo_id=h.memo_id AND revision_id=h.head_revision_id
    LIMIT 1
) r
ORDER BY k.ordinal
LIMIT :size::integer;
