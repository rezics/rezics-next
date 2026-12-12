-- Compare the bounded page with the immutable source address before copying its disclosed fields.
-- Unavailable chapters keep their ordinal and kind but carry neither a title nor a target.
INSERT INTO content.hosted_version_builder_point
  (route,catalogue_id,input_id,source_ordinal,address_segment,source_revision_id,source_stream_id,
   source_offset,source_address_ordinal,occurrence_id,parent_id,position,kind,title,target_thread_id,
   target_post_id,target_document_id,target_revision_id,target_sha256)
SELECT o.route,o.catalogue_id,$3,x.source_ordinal,x.address_segment,x.source_revision_id,x.source_stream_id,
       x.source_offset,x.source_address_ordinal,x.occurrence_id,x.parent_id,x.position,x.kind,x.title,
       x.target_thread_id,x.target_post_id,x.target_document_id,x.target_revision_id,decode(x.target_sha256,'hex')
FROM jsonb_to_recordset($4::jsonb) AS x(
  source_ordinal bigint,address_segment text,source_revision_id uuid,source_stream_id uuid,source_offset bigint,
  source_address_ordinal bigint,occurrence_id uuid,parent_id uuid,position bigint,kind text,title text,
  target_thread_id uuid,target_post_id uuid,target_document_id uuid,target_revision_id uuid,target_sha256 text)
JOIN content.hosted_occurrence o ON o.route=$1 AND o.catalogue_id=$2 AND o.occurrence_id=x.occurrence_id
LEFT JOIN content.hosted_placement p
  ON p.route=o.route AND p.catalogue_id=o.catalogue_id AND p.occurrence_id=o.occurrence_id
    AND p.revision_id=x.source_revision_id AND p.ordinal=x.source_address_ordinal
    AND p.parent_id IS NOT DISTINCT FROM x.parent_id AND p.position=x.position
LEFT JOIN content.hosted_append a
  ON a.route=o.route AND a.catalogue_id=o.catalogue_id AND a.occurrence_id=o.occurrence_id
    AND a.stream_id=x.source_stream_id AND a.append_offset=x.source_offset AND x.parent_id IS NULL
WHERE x.kind=o.kind AND (p.occurrence_id IS NOT NULL OR a.occurrence_id IS NOT NULL)
  AND (x.title IS NULL OR x.title=coalesce(p.title,a.title))
  AND ((x.title IS NULL AND x.target_revision_id IS NULL)
    OR (ROW(x.target_thread_id,x.target_post_id,x.target_document_id,x.target_revision_id,decode(x.target_sha256,'hex'))
        IS NOT DISTINCT FROM
        ROW(o.thread_id,o.post_id,o.document_id,coalesce(p.target_revision_id,a.target_revision_id),
            coalesce(p.body_sha256,a.body_sha256))))
