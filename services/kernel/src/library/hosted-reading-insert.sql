WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route,
         :account_id::uuid AS account_id,
         :subject_id::uuid AS subject_id,
         :catalogue_id::uuid AS catalogue_id,
         :publication_revision_id::uuid AS publication_revision_id,
         :occurrence_id::uuid AS occurrence_id,
         :body_language::nullable(text) AS body_language,
         :target_post_id::nullable(uuid) AS target_post_id,
         :target_document_id::nullable(uuid) AS target_document_id,
         :target_revision_id::uuid AS target_revision_id,
         decode(:target_sha256::text, 'hex') AS target_sha256,
         :document_block_id::nullable(text) AS document_block_id,
         :document_offset::nullable(integer) AS document_offset,
         :revision::bigint AS revision
)
INSERT INTO library.hosted_reading (
  route, account_id, subject_id, catalogue_id, publication_revision_id, occurrence_id,
  body_language, target_post_id, target_document_id, target_revision_id, target_sha256, document_block_id, document_offset, revision
)
SELECT route, account_id, subject_id, catalogue_id, publication_revision_id, occurrence_id,
       body_language, target_post_id, target_document_id, target_revision_id, target_sha256, document_block_id, document_offset, revision
FROM input
ON CONFLICT (route, account_id, subject_id) DO NOTHING
RETURNING revision::text AS revision,
          catalogue_id,
          publication_revision_id,
          occurrence_id,
          body_language,
          target_post_id,
          target_document_id,
          target_revision_id,
          encode(target_sha256, 'hex') AS target_sha256,
          document_block_id,
          document_offset;
