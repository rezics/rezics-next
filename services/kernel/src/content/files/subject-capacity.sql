WITH limits AS (
  SELECT i.*,l.*
  FROM (SELECT :type::text AS subject_type,:subject::nullable(uuid) AS subject_id) i
  CROSS JOIN LATERAL content.file_subject_limits(i.subject_type,i.subject_id) l
), detail AS (
  SELECT jsonb_agg(jsonb_build_object('purpose',p.purpose,
    'usedBytes',COALESCE(b.used_bytes,0),'reservedBytes',COALESCE(b.reserved_bytes,0),
    'files',COALESCE(b.files,0),'reservedFiles',COALESCE(b.reserved_files,0)) || (l.limits->p.purpose)
    ORDER BY p.ordinal) AS purposes
  FROM limits l
  CROSS JOIN unnest(:purposes::text[]) WITH ORDINALITY p(purpose,ordinal)
  LEFT JOIN content.file_subject_balance b ON b.subject_id=l.subject_id AND b.purpose=p.purpose
)
SELECT jsonb_build_object(
  'subjectType',l.subject_type,'revision',l.revision::text,'defaultRevision',l.default_revision::text,
  'overridden',l.overridden,'limitBytes',l.limit_bytes,'usedBytes',COALESCE(b.used_bytes,0),
  'reservedBytes',COALESCE(b.reserved_bytes,0),'purposes',d.purposes) AS item
FROM limits l CROSS JOIN detail d
LEFT JOIN content.file_subject_balance b ON b.subject_id=l.subject_id AND b.purpose='total';
