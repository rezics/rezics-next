SELECT r.revision,r.title,r.description,r.tags,r.subject_ids,r.language,r.kind,r.format_version,
       r.definition,r.created_at,coalesce(p.saved,false) AS saved
FROM templates.creation_template_revision r
LEFT JOIN templates.participation p ON p.route=r.route AND p.template_id=r.template_id AND p.account_id=:viewer::nullable(uuid)
WHERE r.route=:route AND r.template_id=:id AND r.revision=:revision;
