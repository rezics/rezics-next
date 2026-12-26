-- A private save changes only the working version. Every explicit decision
-- copies that version first so the old If-Match can never become current again.
UPDATE content.manuscript
SET head_revision_id=:revision_id::uuid, security_revision=security_revision+1, updated_at=:at::timestamptz,
    visibility=coalesce(:visibility::nullable(text),visibility),
    published_revision_id=CASE :visibility::nullable(text)
      WHEN 'published' THEN :revision_id::uuid
      WHEN 'draft' THEN NULL
      ELSE published_revision_id END
WHERE route=:route AND catalogue_id=:catalogue_id AND document_id=:document_id
  AND head_revision_id=:expected_revision_id::nullable(uuid) AND author_account_id=:author_id
  AND availability='available' AND NOT author_erased AND visibility IN ('draft','published')
RETURNING old.published_revision_id AS previous_published_revision_id;
