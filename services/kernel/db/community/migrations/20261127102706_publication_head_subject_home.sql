-- migrate:up
CREATE INDEX publication_head_subject_home ON community.publication_head (subject_id, route, realm_id)
  WHERE verdict = 'adopt';
-- migrate:down
DROP INDEX community.publication_head_subject_home;
