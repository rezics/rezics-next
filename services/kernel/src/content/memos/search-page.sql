-- Only candidate IDs admitted under both the key and text budgets can reach the literal comparison.
-- Keep the head and revision probes keyed even for a generic parameterized plan.
SELECT k.ordinal::integer AS ordinal, h.memo_id, h.version_id, h.created_at, h.original_captured_at, h.deleted_at, h.pinned, h.tags,
       h.task_total, h.task_open, r.revision_id, r.created_at AS saved_at, r.excerpt
FROM unnest(:ids::uuid[]) WITH ORDINALITY AS k(memo_id,ordinal)
CROSS JOIN LATERAL (
    SELECT route, memo_id, head_revision_id, version_id, created_at, original_captured_at, deleted_at, pinned, tags, task_total, task_open, folded_text
    FROM content.knowledge_memo
    WHERE route=:route::integer AND owner_account_id=:owner::uuid AND memo_id=k.memo_id
      AND deleted_at IS NULL AND purge_started_at IS NULL
      AND (:pin::nullable(boolean) IS NULL OR pinned=:pin::nullable(boolean))
      AND (:tasks::nullable(text) IS NULL OR
           (task_total > 0 AND (:tasks::nullable(text) = 'any' OR
             :tasks::nullable(text) = CASE WHEN task_open > 0 THEN 'open' ELSE 'done' END)))
    LIMIT 1
) h
CROSS JOIN LATERAL (
    SELECT revision_id,created_at,excerpt FROM content.knowledge_memo_revision
    WHERE route=h.route AND memo_id=h.memo_id AND revision_id=h.head_revision_id
    AND (:subject::nullable(uuid) IS NULL OR :subject::nullable(uuid) = ANY(subject_ids))
    LIMIT 1
) r
-- Compare only after the keyed, active head has passed the lateral limit.
WHERE :term::nullable(text) IS NULL OR strpos(h.folded_text,:term::nullable(text))>0
ORDER BY k.ordinal
LIMIT :size::integer;
