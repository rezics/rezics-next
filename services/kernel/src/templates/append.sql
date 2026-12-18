INSERT INTO templates.creation_template_revision
  (route,template_id,revision,author_id,title,description,tags,subject_ids,language,kind,format_version,definition,created_at)
VALUES (:route,:id,:revision,:author_id,:title,:description,:tags::text[],:subject_ids::uuid[],
        :language,:kind,:format_version,:definition::jsonb,:at);
