SELECT content.set_subject_limits(:type::text,:subject::nullable(uuid),:expected::text,:defaultRevision::text,
  NULLIF(:settings::nullable(jsonb),'null'::jsonb));
