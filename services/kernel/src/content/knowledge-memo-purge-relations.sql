-- A pair can touch two selected heads. The raw budget still bounds both selection and deletion.
WITH page AS MATERIALIZED (
    SELECT r.relation_id FROM unnest(:ids::uuid[]) AS m(memo_id)
    CROSS JOIN LATERAL (
        (SELECT relation_id FROM content.knowledge_memo_relation
         WHERE route=:route::integer AND owner_account_id=:owner::uuid AND source_id=m.memo_id
         ORDER BY created_at DESC, relation_id DESC LIMIT :size::integer)
        UNION ALL
        (SELECT relation_id FROM content.knowledge_memo_relation
         WHERE route=:route::integer AND owner_account_id=:owner::uuid AND target_id=m.memo_id
         ORDER BY created_at DESC, relation_id DESC LIMIT :size::integer)
    ) r
    LIMIT :size::integer
)
DELETE FROM content.knowledge_memo_relation e USING page
WHERE e.route=:route::integer AND e.owner_account_id=:owner::uuid AND e.relation_id=page.relation_id;
