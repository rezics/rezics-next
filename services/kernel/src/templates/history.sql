SELECT revision,title,kind,created_at FROM templates.creation_template_revision
WHERE route=$1 AND template_id=$2 AND revision < $3::integer
ORDER BY revision DESC LIMIT 21;
