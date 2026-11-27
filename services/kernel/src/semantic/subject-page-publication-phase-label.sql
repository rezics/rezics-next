SELECT kind, language, property, statement_id::text, operation, body
FROM semantic.current_label_fact
WHERE route = :route::integer AND subject_id = :subject_id::uuid AND language = :language::text;
