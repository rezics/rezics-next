-- migrate:up
-- Execution identity and the grant belong to the linked command transaction.
-- Content only needs the permanent public disclosure, including after an edit.
ALTER TABLE content.thread ADD COLUMN published_by_delegate boolean DEFAULT false NOT NULL;
ALTER TABLE content.thread ADD CONSTRAINT thread_interactive_author CHECK (NOT interactive_pilot OR NOT published_by_delegate);
ALTER TABLE content.post ADD COLUMN published_by_delegate boolean DEFAULT false NOT NULL;

CREATE OR REPLACE TRIGGER thread_identity BEFORE UPDATE ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at', 'discussion_subject_id', 'publication_place_id', 'question', 'interactive_pilot', 'video_comment', 'recorded_transaction_id', 'published_by_delegate');
CREATE OR REPLACE TRIGGER post_identity BEFORE UPDATE ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'post_id', 'reply_to_post_id', 'created_at', 'recorded_transaction_id', 'published_by_delegate');

-- The sender is enrolled only alongside the original insert. Clearing a source
-- destroys claimability. Original transaction and public IDs never change.
CREATE TABLE content.external_contribution (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    publisher_id uuid NOT NULL,
    source_id uuid,
    source_route integer NOT NULL CHECK (source_route BETWEEN 0 AND 65535),
    original_transaction_id uuid NOT NULL,
    claimant_id uuid,
    claim_transaction_id uuid,
    PRIMARY KEY (route, post_id),
    CHECK (source_route = get_byte(uuid_send(source_id),10) * 256 + get_byte(uuid_send(source_id),11)),
    CHECK (claimant_id IS NULL OR (source_id IS NULL AND claimant_id <> publisher_id)),
    CHECK ((claim_transaction_id IS NULL) = (claimant_id IS NULL))
);

-- A private routed seek. Always verify the current Post and enrollment again.
CREATE TABLE content.external_contribution_item (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    source_id uuid NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    PRIMARY KEY (route, post_id),
    CHECK (route = get_byte(uuid_send(source_id),10) * 256 + get_byte(uuid_send(source_id),11))
);
CREATE INDEX external_contribution_page ON content.external_contribution_item (route,source_id,post_id DESC);

CREATE FUNCTION content.guard_external_contribution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.source_id IS NOT NULL AND NEW.claimant_id IS NULL AND EXISTS (
        SELECT FROM content.post p
        WHERE p.route=NEW.route AND p.post_id=NEW.post_id AND p.thread_id=NEW.thread_id
          AND p.head_revision_id=NEW.revision_id AND p.author_account_id=NEW.publisher_id
          AND p.recorded_transaction_id=NEW.original_transaction_id AND NOT p.published_by_delegate
          AND p.xmin::text=(pg_current_xact_id_if_assigned()::text::numeric % 4294967296)::text
    ) THEN RETURN NEW; END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.source_id IS NOT NULL AND NEW.source_id IS NULL
       AND ROW(OLD.route,OLD.post_id,OLD.thread_id,OLD.revision_id,OLD.publisher_id,OLD.source_route,OLD.original_transaction_id)
          IS NOT DISTINCT FROM ROW(NEW.route,NEW.post_id,NEW.thread_id,NEW.revision_id,NEW.publisher_id,NEW.source_route,NEW.original_transaction_id)
    THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Invalid contribution source transition' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER external_contribution_identity BEFORE INSERT OR UPDATE OR DELETE ON content.external_contribution
  FOR EACH ROW EXECUTE FUNCTION content.guard_external_contribution();

CREATE FUNCTION content.guard_contribution_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME = 'thread' THEN target := OLD.first_post_id; ELSE target := OLD.post_id; END IF;
  IF OLD.author_account_id IS DISTINCT FROM NEW.author_account_id AND (
    NEW.security_revision <= OLD.security_revision OR OLD.visibility <> 'published' OR OLD.availability <> 'available'
    OR NOT EXISTS (SELECT FROM content.external_contribution c
      WHERE c.route=OLD.route AND c.post_id=target AND c.thread_id=OLD.thread_id
        AND c.original_transaction_id=OLD.recorded_transaction_id AND c.publisher_id=OLD.author_account_id
        AND c.claimant_id=NEW.author_account_id AND c.xmin::text=(pg_current_xact_id_if_assigned()::text::numeric % 4294967296)::text)
  ) THEN RAISE EXCEPTION 'Post owner change requires a current contribution claim' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER thread_claim_owner BEFORE UPDATE OF author_account_id ON content.thread
  FOR EACH ROW EXECUTE FUNCTION content.guard_contribution_owner();
CREATE TRIGGER post_claim_owner BEFORE UPDATE OF author_account_id ON content.post
  FOR EACH ROW EXECUTE FUNCTION content.guard_contribution_owner();

CREATE FUNCTION content.retire_contribution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE content.external_contribution SET source_id=NULL
   WHERE route=NEW.route AND post_id=NEW.post_id AND source_id IS NOT NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER post_retire_contribution AFTER UPDATE OF availability, head_revision_id, author_erased ON content.post
  FOR EACH ROW WHEN (NEW.availability='erased' OR NEW.author_erased OR OLD.head_revision_id<>NEW.head_revision_id)
  EXECUTE FUNCTION content.retire_contribution();

-- migrate:down
DROP TRIGGER post_retire_contribution ON content.post;
DROP TRIGGER post_claim_owner ON content.post;
DROP TRIGGER thread_claim_owner ON content.thread;
DROP FUNCTION content.retire_contribution();
DROP FUNCTION content.guard_contribution_owner();
DROP TABLE content.external_contribution, content.external_contribution_item;
DROP FUNCTION content.guard_external_contribution();

CREATE OR REPLACE TRIGGER thread_identity BEFORE UPDATE ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'author_account_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at', 'discussion_subject_id', 'publication_place_id', 'question', 'interactive_pilot', 'video_comment');
CREATE OR REPLACE TRIGGER post_identity BEFORE UPDATE ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'post_id', 'reply_to_post_id', 'author_account_id', 'created_at');

ALTER TABLE content.post DROP COLUMN published_by_delegate;
ALTER TABLE content.thread DROP CONSTRAINT thread_interactive_author;
ALTER TABLE content.thread DROP COLUMN published_by_delegate;
