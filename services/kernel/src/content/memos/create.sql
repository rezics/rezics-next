INSERT INTO content.knowledge_memo
    (route, memo_id, owner_account_id, version_id, head_revision_id, created_at, original_captured_at,
     pinned, tags, folded_text, task_total, task_open)
SELECT :route::integer, :memo::uuid, :owner::uuid, :version::uuid, :revision::uuid,
       :at::text::timestamptz, :original::nullable(text)::timestamptz, :pinned::boolean, :tags::text[], :folded::text,
       :task_total::integer, :task_open::integer
WHERE :original::nullable(text) IS NULL OR :original::nullable(text)::timestamptz <= :at::text::timestamptz;
