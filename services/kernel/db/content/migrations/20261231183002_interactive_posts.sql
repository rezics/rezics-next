-- migrate:up
-- A private candidate is the reviewed original, including its effective title,
-- body, target, references and cover. The command claims this exact pair once.
CREATE TABLE content.interactive_submission (
  route integer NOT NULL,
  approval_id uuid NOT NULL,
  package_version_id uuid NOT NULL,
  thread_id uuid NOT NULL,
  place_id uuid NOT NULL,
  author_id uuid NOT NULL,
  author_principal_id uuid,
  reviewer_id uuid,
  target jsonb NOT NULL CHECK (jsonb_typeof(target) = 'object' AND octet_length(target::text) <= 2048),
  title text CHECK (length(title) BETWEEN 1 AND 1024),
  body bytea NOT NULL CHECK (octet_length(body) BETWEEN 1 AND 2097152),
  body_sha256 bytea GENERATED ALWAYS AS (sha256(body)) STORED,
  excerpt text NOT NULL CHECK (length(excerpt) BETWEEN 1 AND 160),
  licence text NOT NULL CHECK (length(licence) BETWEEN 1 AND 128),
  media_ids uuid[] NOT NULL CHECK (cardinality(media_ids) <= 32),
  cover_image_id uuid,
  subject_id uuid,
  subject_ids uuid[] NOT NULL CHECK (cardinality(subject_ids) <= 128),
  draft boolean NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','rejected','published','suspended','withdrawn')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  reason text CHECK (length(reason) BETWEEN 1 AND 1024),
  post_id uuid,
  revision_id uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (route,approval_id),
  FOREIGN KEY (route,package_version_id) REFERENCES content.interactive_package ON DELETE CASCADE,
  CHECK (route = get_byte(uuid_send(approval_id),10)*256+get_byte(uuid_send(approval_id),11)),
  CHECK (route = get_byte(uuid_send(thread_id),10)*256+get_byte(uuid_send(thread_id),11)),
  CHECK (reviewer_id IS DISTINCT FROM author_id),
  CHECK (cover_image_id IS NULL OR cover_image_id = ANY(media_ids)),
  CHECK (subject_id IS NULL OR subject_id = ANY(subject_ids)),
  CHECK ((state IN ('published','suspended')) = (post_id IS NOT NULL)),
  CHECK ((post_id IS NULL) = (revision_id IS NULL)),
  CHECK (post_id IS NULL OR route = get_byte(uuid_send(post_id),10)*256+get_byte(uuid_send(post_id),11)),
  CHECK (revision_id IS NULL OR route = get_byte(uuid_send(revision_id),10)*256+get_byte(uuid_send(revision_id),11))
);
CREATE UNIQUE INDEX interactive_revision ON content.interactive_submission(route,thread_id,post_id,revision_id)
  WHERE revision_id IS NOT NULL;
CREATE INDEX interactive_review_package ON content.interactive_submission(route,package_version_id,state);
CREATE INDEX interactive_review_cleanup ON content.interactive_submission(route,package_version_id,approval_id);
CREATE UNIQUE INDEX interactive_review_current ON content.interactive_submission(route,package_version_id)
  WHERE state IN ('pending','approved');
CREATE INDEX interactive_author_principal ON content.interactive_submission(author_principal_id,approval_id)
  WHERE author_principal_id IS NOT NULL;
CREATE INDEX interactive_review_reviewer ON content.interactive_submission(reviewer_id,approval_id)
  WHERE reviewer_id IS NOT NULL;
CREATE INDEX interactive_author_queue ON content.interactive_submission(author_id,approval_id);
CREATE INDEX interactive_author_state ON content.interactive_submission(author_id,state,approval_id);
CREATE INDEX interactive_review_queue ON content.interactive_submission(approval_id);
CREATE INDEX interactive_review_state ON content.interactive_submission(state,approval_id);

CREATE TABLE content.interactive_decision (
  route integer NOT NULL,
  approval_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 1),
  reviewer_id uuid,
  decision text NOT NULL CHECK (decision IN ('approve','reject','suspend','restore','withdraw','publish')),
  reason text CHECK (length(reason) BETWEEN 1 AND 1024),
  decided_at timestamptz NOT NULL,
  PRIMARY KEY (route,approval_id,version),
  FOREIGN KEY (route,approval_id) REFERENCES content.interactive_submission ON DELETE CASCADE
);
CREATE INDEX interactive_decision_reviewer ON content.interactive_decision(reviewer_id,approval_id,version)
  WHERE reviewer_id IS NOT NULL;

-- migrate:down
DROP TABLE content.interactive_decision;
DROP TABLE content.interactive_submission;
