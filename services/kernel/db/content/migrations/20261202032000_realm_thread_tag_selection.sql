-- migrate:up
ALTER TABLE content.realm_subject_candidate ADD COLUMN public_concept boolean NOT NULL DEFAULT false;

-- Initialize existing derived keys from their exact current native opening and Concept.
UPDATE content.realm_subject_candidate c
SET public_concept = true
FROM content.thread t
JOIN content.post p ON (p.route, p.thread_id, p.post_id) = (t.route, t.thread_id, t.first_post_id)
JOIN content.revision r ON (r.route, r.thread_id, r.post_id, r.revision_id) =
  (p.route, p.thread_id, p.post_id, p.head_revision_id)
JOIN content.board b ON b.route = get_byte(uuid_send(t.board_id), 10) * 256 + get_byte(uuid_send(t.board_id), 11)
  AND b.board_id = t.board_id
WHERE c.active AND c.kind = 'discussion'
  AND t.route = get_byte(uuid_send(c.thread_id), 10) * 256 + get_byte(uuid_send(c.thread_id), 11)
  AND t.thread_id = c.thread_id AND t.board_id = c.board_id
  AND t.kind = 'discussion' AND t.visibility = 'published' AND t.availability = 'available'
  AND p.post_id = c.opening_id AND p.visibility = 'published' AND p.availability = 'available' AND p.deleted_at IS NULL
  AND r.revision_id = c.revision_id AND r.availability = 'available' AND c.original_id = ANY(r.subject_ids)
  AND b.realm_id = c.realm_id AND b.visibility = 'published' AND b.purpose = 'discussion'
  AND EXISTS (
    SELECT 1 FROM semantic.subject s
    WHERE s.route = get_byte(uuid_send(c.original_id), 10) * 256 + get_byte(uuid_send(c.original_id), 11)
      AND s.subject_id = c.original_id AND s.type = 'skos:Concept'
  );

CREATE INDEX realm_thread_tag_selection ON content.realm_subject_candidate
  (route, realm_id, terminal_id, thread_id)
  WHERE active AND kind = 'discussion' AND public_concept AND original_id = terminal_id;

-- migrate:down
DROP INDEX content.realm_thread_tag_selection;
ALTER TABLE content.realm_subject_candidate DROP COLUMN public_concept;
