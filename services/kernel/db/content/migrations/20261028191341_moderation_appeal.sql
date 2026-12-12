-- migrate:up
CREATE TABLE content.moderation_appeal (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  appeal_id uuid NOT NULL,
  decision_id uuid NOT NULL,
  appellant_account_id uuid,
  statement text CHECK (char_length(statement) BETWEEN 1 AND 2000),
  thread_id uuid NOT NULL,
  board_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  outcome text CHECK (outcome IN ('upheld', 'reversed')),
  resolver_account_id uuid,
  resolver_statement text CHECK (char_length(resolver_statement) BETWEEN 1 AND 2000),
  resolved_at timestamptz,
  PRIMARY KEY (route, appeal_id),
  UNIQUE (route, decision_id),
  FOREIGN KEY (route, decision_id) REFERENCES content.moderation_decision (route, decision_id),
  CHECK (route = get_byte(uuid_send(appeal_id), 10) * 256 + get_byte(uuid_send(appeal_id), 11)),
  CHECK (route = get_byte(uuid_send(thread_id), 10) * 256 + get_byte(uuid_send(thread_id), 11)),
  CHECK ((appellant_account_id IS NULL) = (statement IS NULL)),
  CHECK ((resolver_account_id IS NULL) = (resolver_statement IS NULL)),
  CHECK ((outcome IS NULL AND resolver_account_id IS NULL AND resolved_at IS NULL)
    OR (outcome IS NOT NULL AND resolved_at IS NOT NULL))
);

-- Erasure removes a party and that party's private text together. Never reopen
-- an abandoned case or repopulate a minimized party on a delayed resolution.
CREATE FUNCTION content.guard_appeal_parties() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.appellant_account_id IS NULL OR (NEW.outcome IS NOT NULL AND NEW.resolver_account_id IS NULL) THEN
      RAISE EXCEPTION 'New appeal party missing' USING ERRCODE='23514';
    END IF;
  ELSIF (NEW.appellant_account_id IS NOT NULL AND
         (NEW.appellant_account_id, NEW.statement) IS DISTINCT FROM (OLD.appellant_account_id, OLD.statement))
    OR (OLD.outcome IS NOT NULL AND (
         (NEW.outcome, NEW.resolved_at) IS DISTINCT FROM (OLD.outcome, OLD.resolved_at)
         OR (NEW.resolver_account_id IS NOT NULL AND
             (NEW.resolver_account_id, NEW.resolver_statement)
             IS DISTINCT FROM (OLD.resolver_account_id, OLD.resolver_statement))))
    OR (OLD.outcome IS NULL AND NEW.outcome IS NOT NULL AND
         (NEW.appellant_account_id IS NULL OR NEW.resolver_account_id IS NULL)) THEN
    RAISE EXCEPTION 'Invalid appeal party transition' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_appeal_parties BEFORE INSERT OR UPDATE ON content.moderation_appeal
  FOR EACH ROW EXECUTE FUNCTION content.guard_appeal_parties();
CREATE INDEX moderation_appeal_thread_pending_idx ON content.moderation_appeal
  (route, thread_id, created_at DESC, appeal_id DESC) WHERE outcome IS NULL AND appellant_account_id IS NOT NULL;

-- Recipient-route projection, filled by committed appeal events. Statements and
-- authority remain on the decision route; lists recheck each selected target.
CREATE TABLE content.moderation_appeal_board (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  board_id uuid NOT NULL,
  appeal_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  pending boolean NOT NULL,
  PRIMARY KEY (route, board_id, appeal_id),
  CHECK (route = get_byte(uuid_send(board_id), 10) * 256 + get_byte(uuid_send(board_id), 11))
);
CREATE INDEX moderation_appeal_board_pending_idx ON content.moderation_appeal_board
  (route, board_id, created_at DESC, appeal_id DESC) WHERE pending;

-- migrate:down
DROP TABLE content.moderation_appeal_board;
DROP TABLE content.moderation_appeal;
DROP FUNCTION content.guard_appeal_parties();
