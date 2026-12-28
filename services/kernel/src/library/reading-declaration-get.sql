SELECT revision FROM library.reading_declaration
WHERE route=:route AND subject_id=:subject_id LIMIT 1;
