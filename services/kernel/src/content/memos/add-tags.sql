INSERT INTO content.knowledge_memo_tag (route,memo_id,slot,owner_account_id,tag_key,captured_at)
SELECT m.route,m.memo_id,k.slot::smallint,m.owner_account_id,k.tag_key,m.captured_at
FROM content.knowledge_memo m
CROSS JOIN unnest(:keys::text[]) WITH ORDINALITY AS k(tag_key,slot)
WHERE m.route=:route AND m.memo_id=:memo AND m.deleted_at IS NULL AND m.purge_started_at IS NULL;
