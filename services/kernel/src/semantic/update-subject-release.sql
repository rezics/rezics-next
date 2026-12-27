UPDATE semantic.subject
SET current_release = :release::text, current_revision = current_revision + 1
WHERE route = :route::integer AND subject_id = :subject_id::uuid;
