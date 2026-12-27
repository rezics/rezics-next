-- Page admission already owns this Subject point. This counter is independent
-- of membership, editorial changes and security, including a foreign Source loss.
UPDATE semantic.subject_page_publication
SET link_date_version = link_date_version + 1
WHERE route = :route::integer AND subject_id = :subject_id::uuid
RETURNING link_date_version::text;
