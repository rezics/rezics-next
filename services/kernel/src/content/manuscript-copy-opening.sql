-- An editor or visibility decision supplies no snapshot. The body and all
-- related selections then come directly from the exact working revision.
INSERT INTO content.manuscript_revision
  (route,catalogue_id,document_id,revision_id,title,title_editor_id,body,body_sha256,
   licence,subject_ids,media_ids,byline_claim_id,byline_subject_id,byline_label,recorded_transaction_id,recorded_at)
SELECT r.route,r.catalogue_id,r.document_id,:revision_id::uuid,:title::text,:editor::nullable(uuid),
       coalesce(:body::nullable(bytea),r.body),coalesce(:sha::nullable(bytea),r.body_sha256),
       coalesce(:licence::nullable(text),r.licence),
       CASE WHEN :revise::boolean THEN :subject_ids::uuid[] ELSE r.subject_ids END,
       CASE WHEN :revise::boolean THEN :media_ids::uuid[] ELSE r.media_ids END,
       CASE WHEN :replace_byline::boolean THEN :claim::nullable(uuid) ELSE r.byline_claim_id END,
       CASE WHEN :replace_byline::boolean THEN :subject::nullable(uuid) ELSE r.byline_subject_id END,
       CASE WHEN :replace_byline::boolean THEN :label::nullable(text) ELSE r.byline_label END,
       :transaction_id::uuid,:at::timestamptz
FROM content.manuscript d JOIN content.manuscript_revision r USING (route,catalogue_id,document_id)
WHERE d.route=:route::integer AND d.catalogue_id=:catalogue_id::uuid AND d.document_id=d.catalogue_id
  AND d.head_revision_id=:expected::uuid AND r.revision_id=d.head_revision_id AND r.availability='available'
RETURNING encode(body_sha256,'hex') AS sha256, media_ids;
