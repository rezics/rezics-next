-- A supplied copy source is always an exact opening in this Book. Hard-held
-- versions cannot serve as a new revision's source, even for the author.
SELECT h.title AS head_title, h.title_editor_id AS head_editor,
       content.manuscript_title_terminal(h.route,h.title_editor_id) AS head_terminal,
       h.byline_claim_id, h.byline_subject_id, h.byline_label,
       s.title AS source_title, s.title_editor_id AS source_editor,
       content.manuscript_title_terminal(s.route,s.title_editor_id) AS source_terminal
FROM content.manuscript m
JOIN content.manuscript_revision h USING (route,catalogue_id,document_id)
JOIN content.manuscript_revision s USING (route,catalogue_id,document_id)
WHERE m.route=:route::integer AND m.catalogue_id=:catalogue_id::uuid AND m.document_id=m.catalogue_id
  AND m.head_revision_id=:expected::uuid AND h.revision_id=m.head_revision_id
  AND s.revision_id=coalesce(:source::nullable(uuid),m.head_revision_id)
  AND h.availability='available' AND s.availability='available'
  AND NOT EXISTS (
    SELECT 1 FROM content.manuscript_revision_restriction x
    WHERE x.route=s.route AND x.catalogue_id=s.catalogue_id AND x.document_id=s.document_id
      AND x.revision_id=s.revision_id AND x.mode='hard' AND x.lifted_at IS NULL
  )
LIMIT 1;
