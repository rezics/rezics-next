SELECT content.advance_manuscript_estimate(
  :route::integer, :catalogue_id::uuid, :previous_publication_id::uuid, :publication_id::uuid,
  :document_id::uuid, :previous_revision_id::nullable(uuid), :revision_id::uuid
) AS advanced;
