WITH page AS MATERIALIZED (
    SELECT table_id FROM content.knowledge_table
    WHERE route = :route AND owner_account_id = :owner AND NOT legal_hold
    ORDER BY table_id LIMIT :size::integer FOR UPDATE
), erased AS (
    DELETE FROM content.knowledge_table target USING page
    WHERE target.route = :route AND target.owner_account_id = :owner AND target.table_id = page.table_id
      AND NOT target.legal_hold
    RETURNING 1
)
SELECT count(*)::integer AS removed, EXISTS (
    SELECT 1 FROM content.knowledge_table WHERE route = :route AND owner_account_id = :owner
) AS had_tables FROM erased;
