SELECT r.revision,r.title,r.description,r.tags,r.subject_ids,r.language,r.kind,r.format_version,
       r.definition,r.created_at,coalesce(p.saved,false) AS saved
FROM templates.creation_template_revision r
LEFT JOIN templates.participation p ON p.route=r.route AND p.template_id=r.template_id AND p.account_id=$4::uuid
WHERE r.route=$1 AND r.template_id=$2 AND r.revision=$3;
