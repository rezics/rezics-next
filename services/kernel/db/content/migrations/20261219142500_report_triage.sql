-- migrate:up
-- Ordered at the report home while holding the case lock shared with resolution.
CREATE TABLE content.report_triage (
  route integer NOT NULL,
  report_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  actor_id uuid NOT NULL,
  changed_at timestamptz NOT NULL,
  assignee_id uuid,
  offered_to uuid,
  urgent boolean NOT NULL,
  note text CHECK (char_length(btrim(note)) BETWEEN 1 AND 1000),
  PRIMARY KEY (route, report_id, revision),
  FOREIGN KEY (route, report_id) REFERENCES content.report(route, report_id),
  CHECK (offered_to IS NULL OR (assignee_id IS NOT NULL AND assignee_id <> offered_to))
);
CREATE INDEX report_triage_notes ON content.report_triage (route, report_id, revision DESC) WHERE note IS NOT NULL;

-- An account-local locator only. Keep inactive revisions to fence delayed deliveries.
CREATE TABLE content.report_assignment (
  route integer NOT NULL CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
  account_id uuid NOT NULL,
  report_id uuid NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  active boolean NOT NULL,
  PRIMARY KEY (route, account_id, report_id)
);
CREATE INDEX report_assignment_page ON content.report_assignment (route, account_id, report_id) WHERE active;

-- migrate:down
-- Forward only. Private moderation records survive rollback.
