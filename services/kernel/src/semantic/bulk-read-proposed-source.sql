-- Maintained assertions retain their source but are never owned by whole-row reconciliation.
SELECT r.source, c.property, c.slot_id::text AS slot_id, c.release,
  c.relation AND NOT c.erasure_private AND NOT EXISTS (
    SELECT 1 FROM semantic.retraction t
    WHERE t.route=c.route AND t.subject_id=c.subject_id AND t.candidate_id=c.candidate_id
  ) AS withdraw_relation,
  c.property='schema:wordCount' AND NOT EXISTS (
    SELECT 1 FROM semantic.source_candidate sc
    WHERE sc.route=c.route AND sc.subject_id=c.subject_id AND sc.candidate_id=c.candidate_id
      AND sc.source=r.source->>'source' AND sc.external_id=r.source->>'external_id'
      AND sc.field_group=r.source->>'field_group'
  ) AS outside_word_import
FROM semantic.candidate c JOIN semantic.revision r
ON r.route = c.route AND r.subject_id = c.subject_id AND r.revision = c.revision
WHERE c.route = :route::integer AND c.subject_id = :subject_id::uuid AND c.candidate_id = :candidate_id::uuid;
