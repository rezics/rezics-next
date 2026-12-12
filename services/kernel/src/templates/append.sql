INSERT INTO templates.creation_template_revision
  (route,template_id,revision,author_id,title,description,tags,subject_ids,language,kind,format_version,definition,created_at)
VALUES ($1,$2,$3,$4,$5,$6,$7::text[],$8::uuid[],$9,$10,$11,$12::jsonb,$13);
