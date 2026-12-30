-- Only the selected branch can return a row, always by the exact retained episode.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :owner_id::uuid AS owner_id, :kind::text AS kind,
         :id::uuid AS id, :parent::nullable(uuid) AS parent_id, :episode::uuid AS episode
)
SELECT d.deleted_revision AS revision, d.subject_id::text AS title, d.state AS detail, d.audience='public' AS visible
FROM library.entry_deleted d, input i
WHERE i.kind='library_entry' AND d.route=i.route AND d.account_id=i.owner_id
  AND d.subject_id=i.id AND d.deletion_id=i.episode
UNION ALL
SELECT c.revision, coalesce(c.location, c.source, c.subject_id::text), c.note, false
FROM library.copy c, input i
WHERE i.kind='library_copy' AND c.route=i.route AND c.account_id=i.owner_id
  AND c.copy_id=i.id AND c.deletion_id=i.episode
UNION ALL
SELECT l.revision, l.normalized_name, NULL, false
FROM library.personal_label l, input i
WHERE i.kind='library_label' AND l.route=i.route AND l.account_id=i.owner_id
  AND l.label_id=i.id AND l.deleted_at IS NOT NULL AND l.transaction_id=i.episode
UNION ALL
SELECT p.revision, p.subject_id::text, p.note, true
FROM library.published_log p, input i
WHERE i.kind='library_published_log' AND p.route=i.route AND p.account_id=i.owner_id
  AND p.log_id=i.id AND p.deletion_id=i.episode AND p.deleted
UNION ALL
SELECT c.revision, c.title, c.description, c.visibility='public'
FROM library.collection c, input i
WHERE i.kind='library_collection' AND c.route=i.route AND c.curator_account_id=i.owner_id
  AND c.collection_id=i.id AND c.deletion_id=i.episode AND c.state='deleted'
UNION ALL
SELECT m.deletion_revision::integer, c.title, coalesce(m.note,m.target_id::text), c.visibility='public'
FROM input i
JOIN library.collection c ON c.route=i.route AND c.collection_id=i.parent_id AND c.curator_account_id=i.owner_id
JOIN library.collection_member m ON m.route=c.route AND m.collection_id=c.collection_id
WHERE i.kind='library_collection_member' AND m.member_id=i.id AND m.deletion_id=i.episode
LIMIT 1;
