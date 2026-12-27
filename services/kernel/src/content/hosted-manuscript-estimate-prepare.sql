SELECT content.prepare_manuscript_estimate(
  :route::integer, :catalogue_id::uuid, :generation_id::uuid, :generation_sequence::text::bigint,
  :documents::uuid[], :revisions::uuid[]
) AS prepared;
