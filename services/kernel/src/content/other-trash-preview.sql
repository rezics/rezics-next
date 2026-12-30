WITH target AS NOT MATERIALIZED (
 SELECT :route::integer AS route,:owner_id::uuid AS owner_id,:kind::text AS kind,:id::uuid AS id,
        :parent::nullable(uuid) AS parent,:episode::uuid AS episode
)
SELECT m.excerpt AS title, NULL::text AS detail, false AS exposed
FROM target t
JOIN content.knowledge_memo h ON h.route=t.route AND h.owner_account_id=t.owner_id AND h.memo_id=t.id
JOIN content.knowledge_memo_revision m ON m.route=h.route AND m.memo_id=h.memo_id AND m.revision_id=h.head_revision_id
WHERE t.kind='knowledge_memo' AND h.version_id=t.episode AND h.deleted_at IS NOT NULL AND h.purge_started_at IS NULL
UNION ALL
SELECT r.title,NULL,false
FROM target t
JOIN content.knowledge_notebook n ON n.route=t.route AND n.owner_account_id=t.owner_id AND n.notebook_id=t.parent
JOIN content.knowledge_document d ON d.route=n.route AND d.notebook_id=n.notebook_id AND d.document_id=t.id
JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
WHERE t.kind='knowledge_document' AND d.deleted_at IS NOT NULL AND NOT d.account_erased
 AND content.knowledge_document_eligible(d.route,d.document_id,true)
UNION ALL
SELECT k.name,NULL,false
FROM target t JOIN content.knowledge_table k ON k.route=t.route AND k.owner_account_id=t.owner_id AND k.table_id=t.id
WHERE t.kind='knowledge_table' AND k.deleted_at IS NOT NULL AND NOT k.legal_hold
UNION ALL
SELECT c.title,NULL,false
FROM target t JOIN content.conversation c ON c.route=t.route AND c.owner_account_id=t.owner_id AND c.conversation_id=t.id
WHERE t.kind='conversation' AND c.deleted_at IS NOT NULL AND c.public_id IS NULL
UNION ALL
SELECT v.info->>'title',v.version,v.public
FROM target t JOIN content.benchmark_version v ON v.route=t.route AND v.owner_id=t.owner_id AND v.id=t.id
WHERE t.kind='benchmark_version' AND v.deleted_at IS NOT NULL
UNION ALL
SELECT e.id::text,NULL,v.public
FROM target t JOIN content.benchmark_version v ON v.route=t.route AND v.id=t.parent
JOIN content.benchmark_entry e ON e.version_id=v.id AND e.author_id=t.owner_id AND e.id=t.id
JOIN access.account a ON a.route=v.route AND a.account_id=v.owner_id AND a.state='active' AND NOT a.authn_fenced
WHERE t.kind='benchmark_entry' AND e.deleted_at IS NOT NULL AND v.deleted_at IS NULL AND (v.public OR v.owner_id=t.owner_id)
UNION ALL
SELECT r.evidence->>'method',r.evidence->>'metric',r.public
FROM target t JOIN content.benchmark_report r ON r.route=t.route AND r.owner_id=t.owner_id AND r.id=t.id
WHERE t.kind='benchmark_report' AND r.deleted_at IS NOT NULL
UNION ALL
SELECT m.draft->>'title',NULL,false
FROM target t JOIN content.music_submission m ON m.route=t.route AND m.owner_id=t.owner_id AND m.id=t.id
WHERE t.kind='music_submission' AND m.deleted_at IS NOT NULL
UNION ALL
SELECT s.draft->>'title',NULL,false
FROM target t JOIN content.video_submission s ON s.route=t.route AND s.owner_id=t.owner_id AND s.id=t.id
WHERE t.kind='video_submission' AND s.deleted_at IS NOT NULL AND s.state<>'erased';
