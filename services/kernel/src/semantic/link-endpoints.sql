-- Read the original endpoint and its key clock together. A redirect is not
-- authority to substitute the terminal's type, labels or revision.
SELECT s.subject_id::text AS id, s.type, s.visibility, moved.target::text AS redirect, s.revision, s.security_revision::text AS security,
       COALESCE(labels.body, '{}'::jsonb) AS labels
FROM jsonb_to_recordset(:points::jsonb) requested(route integer, id uuid, named boolean)
JOIN LATERAL (
  SELECT subject_id, type, security_revision, visibility,
         COALESCE(CASE WHEN pg_current_xact_id_if_assigned() IS NULL THEN current_revision END, (
           SELECT revision FROM semantic.revision
           WHERE route=requested.route AND subject_id=requested.id ORDER BY revision DESC LIMIT 1
         )) AS revision
  FROM semantic.subject
  WHERE route=requested.route AND subject_id=requested.id
  LIMIT 1
) s ON s.revision IS NOT NULL
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE route=requested.route AND subject_id=requested.id ORDER BY sequence DESC LIMIT 1
) moved ON true
LEFT JOIN LATERAL (
  SELECT jsonb_object_agg(language, body) AS body FROM semantic.current_label_fact
  WHERE requested.named AND s.visibility='visible' AND moved.target IS NULL
    AND route=requested.route AND subject_id=requested.id
) labels ON true;
