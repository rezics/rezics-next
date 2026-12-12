INSERT INTO atlas.revision (route,atlas_id,revision,author_id,title,description,subject_ids,definition,created_at)
VALUES ($1,$2,$3,$4,$5,$6,$7::uuid[],$8::jsonb,$9);
