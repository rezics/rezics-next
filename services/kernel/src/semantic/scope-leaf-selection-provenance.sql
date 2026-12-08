-- One Source provenance authority, shared by public Source and native leaf reads.
-- Point plans include the fallback for expanded compact candidates whose proposal
-- has no source tuple. Payload guarding never treats withheld provenance as absent.
-- A revision with no source may store JSON null. Normalize it before fallback
-- and byte accounting, since the driver decodes both null representations alike.
WITH input AS NOT MATERIALIZED (
  SELECT :max_bytes::integer AS max_bytes
), entries AS MATERIALIZED (
  SELECT * FROM unnest(:routes::integer[], :subjects::uuid[], :candidates::uuid[], :slots::uuid[])
    AS e(route, subject_id, candidate_id, slot_id)
), provenance AS MATERIALIZED (
  SELECT e.subject_id::text AS subject_id, e.candidate_id::text AS id, p.source, p.revision
  FROM entries e
  CROSS JOIN LATERAL semantic.selected_candidate_provenance(e.route, e.subject_id, e.candidate_id, e.slot_id) p
)
SELECT subject_id, id, revision, COALESCE(octet_length(source::text), 0) AS source_bytes,
       CASE WHEN source IS NULL OR octet_length(source::text) <= input.max_bytes THEN source END AS source
FROM provenance CROSS JOIN input;
