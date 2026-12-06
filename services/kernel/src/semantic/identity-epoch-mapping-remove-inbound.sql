WITH input AS (
 SELECT $1::integer route,$2::uuid subject_id,$3::uuid context_id,$4::text property,
   $5::uuid source_subject_id,$6::uuid statement_id,$7::uuid filter_value,
   $8::integer source_revision,$9::bigint source_security_revision
), removed AS (
 DELETE FROM semantic.inbound_link l USING input i
 WHERE (l.route,l.subject_id,l.context_id,l.property,l.source_subject_id,l.statement_id,l.filter_value)=
   (i.route,i.subject_id,i.context_id,i.property,i.source_subject_id,i.statement_id,i.filter_value)
   AND (l.source_revision,l.source_security_revision)<=(i.source_revision,i.source_security_revision)
 RETURNING l.route,l.subject_id,l.context_id,l.property,l.filter_value,l.present
)
INSERT INTO semantic.inbound_link_count(route,subject_id,property,filter_value,value)
SELECT r.route,r.subject_id,r.property,r.filter_value,COALESCE(c.value,0)-1
FROM removed r
LEFT JOIN semantic.inbound_link_count c
  ON (c.route,c.subject_id,c.property,c.filter_value)=(r.route,r.subject_id,r.property,r.filter_value)
WHERE r.context_id='00000000-0000-8000-8000-000000000000'::uuid AND r.present
ON CONFLICT(route,subject_id,property,filter_value) DO UPDATE SET value=EXCLUDED.value;
