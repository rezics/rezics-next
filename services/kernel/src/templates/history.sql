SELECT revision,title,kind,created_at FROM templates.creation_template_revision
WHERE route=:route AND template_id=:id AND revision < :before::integer
ORDER BY revision DESC LIMIT 21;
