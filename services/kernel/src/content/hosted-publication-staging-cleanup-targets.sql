WITH input AS MATERIALIZED (
  SELECT :route::integer AS route,
         :catalogue_id::uuid AS catalogue_id,
         :stage_id::uuid AS stage_id,
         :after_source_key::text COLLATE "C" AS after_source_key,
         :after_document_id::uuid AS after_document_id,
         :after_revision_id::uuid AS after_revision_id,
         :after_sha256::text AS after_sha256,
         :row_limit::integer AS row_limit
),
page AS MATERIALIZED (
  SELECT target.source_key,target.document_id,target.target_revision_id,target.body_sha256
  FROM content.hosted_publication_staging_target target
  CROSS JOIN input
  WHERE target.route=input.route AND target.catalogue_id=input.catalogue_id
    AND target.stage_id=input.stage_id
    AND ROW(target.source_key,target.document_id,target.target_revision_id,target.body_sha256) >
        ROW(COALESCE(input.after_source_key,''),input.after_document_id,input.after_revision_id,
            decode(input.after_sha256,'hex'))
  ORDER BY target.source_key,target.document_id,target.target_revision_id,target.body_sha256
  LIMIT (SELECT row_limit FROM input)
)
DELETE FROM content.hosted_publication_staging_target target
USING page, input
WHERE target.route=input.route AND target.catalogue_id=input.catalogue_id
  AND target.stage_id=input.stage_id
  AND target.source_key=page.source_key AND target.document_id=page.document_id
  AND target.target_revision_id=page.target_revision_id
  AND target.body_sha256=page.body_sha256
RETURNING target.source_key,target.document_id,target.target_revision_id,
          encode(target.body_sha256,'hex') AS body_sha256;
