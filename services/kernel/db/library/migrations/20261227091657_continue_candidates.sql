-- migrate:up
-- A candidate is a seek key only. The reader still folds current, disclosed originals.
ALTER TABLE library.owner_index_pin ADD COLUMN continue_roles jsonb;
CREATE INDEX owner_continue_pin ON library.owner_index_pin (route, account_id, pin)
  WHERE NOT meaning_ready OR continue_roles IS NULL;
ALTER TABLE library.owner_member_index ADD COLUMN continue_candidate boolean;
CREATE INDEX owner_continue_pending ON library.owner_member_index (route, account_id, subject_id)
  WHERE continue_candidate IS NULL;
DROP INDEX library.owner_index_activity;
CREATE INDEX owner_continue_activity ON library.owner_member_index (route, account_id, activity_at DESC, subject_id)
  WHERE continue_candidate AND activity_at IS NOT NULL;

CREATE FUNCTION library.owner_continue_support(r integer, a uuid, s uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM library.progress_session
      WHERE route=r AND account_id=a AND subject_id=s AND state='active') THEN true
    WHEN e.state IS NULL THEN false
    WHEN e.library_profile_pin IS NULL OR e.owner_write_seq IS NULL THEN true
    WHEN p.continue_roles IS NULL THEN NULL
    ELSE COALESCE((p.continue_roles->>e.state)::boolean,true)
  END
  FROM (VALUES (1)) AS seed(n)
  LEFT JOIN library.entry e ON (e.route,e.account_id,e.subject_id)=(r,a,s)
  LEFT JOIN library.owner_index_pin p ON (p.route,p.account_id,p.pin)=(r,a,e.library_profile_pin);
$$;

CREATE OR REPLACE FUNCTION library.initialize_owner_activity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  SELECT a.activity_at,a.activity_unknown INTO NEW.activity_at,NEW.activity_unknown
    FROM library.owner_original_activity(NEW.route,NEW.account_id,NEW.subject_id) a;
  NEW.continue_candidate := library.owner_continue_support(NEW.route,NEW.account_id,NEW.subject_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION library.refresh_owner_activity(r integer, a uuid, s uuid) RETURNS void
    LANGUAGE sql
    AS $$
  WITH v AS MATERIALIZED (
    SELECT x.*,library.owner_continue_support(r,a,s) AS candidate
    FROM library.owner_original_activity(r,a,s) x
  )
  UPDATE library.owner_member_index i SET activity_at=v.activity_at,activity_unknown=v.activity_unknown,
    continue_candidate=v.candidate FROM v
    WHERE i.route=r AND i.account_id=a AND i.subject_id=s
      AND (i.activity_at,i.activity_unknown,i.continue_candidate)
        IS DISTINCT FROM (v.activity_at,v.activity_unknown,v.candidate);
$$;

-- Session eligibility can change without an activity timestamp change. State changes can tie too.
CREATE OR REPLACE TRIGGER zzz_owner_activity_entry_update AFTER UPDATE OF activity_at, subject_id, state, library_profile_pin, owner_write_seq ON library.entry FOR EACH ROW WHEN ((old.* IS DISTINCT FROM new.*)) EXECUTE FUNCTION library.maintain_owner_activity();
CREATE TRIGGER zzz_owner_activity_session_rows AFTER INSERT OR DELETE ON library.progress_session FOR EACH ROW EXECUTE FUNCTION library.maintain_owner_activity();
CREATE TRIGGER zzz_owner_activity_session_update AFTER UPDATE OF state, subject_id ON library.progress_session FOR EACH ROW WHEN ((old.* IS DISTINCT FROM new.*)) EXECUTE FUNCTION library.maintain_owner_activity();

-- A support and the most recent activity may be on different originals. Carry both possible
-- order keys on non-self mappings only. Each disappears with that exact canonical generation.
ALTER TABLE library.canonical_source_reference
  ADD COLUMN continue_original_at timestamptz,
  ADD COLUMN continue_terminal_at timestamptz;

CREATE FUNCTION library.continue_alias_activity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner uuid;
BEGIN
  SELECT COALESCE(g.logical_owner_id,(g.basis->'authority'->>'curatorAccountId')::uuid)
    INTO owner FROM library.canonical_source_generation g
    WHERE (g.route,g.collection_id,g.generation)=(NEW.route,NEW.collection_id,NEW.generation)
      AND g.basis->'authority'->>'kind'='private_builtin';
  IF owner IS NOT NULL AND NEW.collection_id=library.everything_source_id(owner) THEN
    SELECT v.activity_at INTO NEW.continue_original_at
      FROM library.owner_original_activity(NEW.route,owner,NEW.stored_subject_id) v;
    SELECT v.activity_at INTO NEW.continue_terminal_at
      FROM library.owner_original_activity(NEW.route,owner,NEW.canonical_subject_id) v;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER continue_alias_activity BEFORE INSERT ON library.canonical_source_reference FOR EACH ROW WHEN (((new.driver >= 1) AND (new.driver <= 4) AND (new.stored_subject_id <> new.canonical_subject_id))) EXECUTE FUNCTION library.continue_alias_activity();
CREATE INDEX continue_original_activity ON library.canonical_source_reference (route, collection_id, generation, continue_original_at DESC, canonical_subject_id)
  WHERE continue_original_at IS NOT NULL;
CREATE INDEX continue_terminal_activity ON library.canonical_source_reference (route, collection_id, generation, continue_terminal_at DESC, canonical_subject_id)
  WHERE continue_terminal_at IS NOT NULL;

-- migrate:down
DROP TRIGGER continue_alias_activity ON library.canonical_source_reference;
DROP FUNCTION library.continue_alias_activity();
ALTER TABLE library.canonical_source_reference DROP COLUMN continue_original_at, DROP COLUMN continue_terminal_at;
DROP TRIGGER zzz_owner_activity_session_update ON library.progress_session;
DROP TRIGGER zzz_owner_activity_session_rows ON library.progress_session;
CREATE OR REPLACE TRIGGER zzz_owner_activity_entry_update AFTER UPDATE OF activity_at, subject_id ON library.entry FOR EACH ROW WHEN ((old.* IS DISTINCT FROM new.*)) EXECUTE FUNCTION library.maintain_owner_activity();
CREATE OR REPLACE FUNCTION library.initialize_owner_activity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  SELECT a.activity_at,a.activity_unknown INTO NEW.activity_at,NEW.activity_unknown
    FROM library.owner_original_activity(NEW.route,NEW.account_id,NEW.subject_id) a;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION library.refresh_owner_activity(r integer, a uuid, s uuid) RETURNS void
    LANGUAGE sql
    AS $$
  UPDATE library.owner_member_index i SET activity_at=v.activity_at,activity_unknown=v.activity_unknown
    FROM library.owner_original_activity(r,a,s) v
    WHERE i.route=r AND i.account_id=a AND i.subject_id=s
      AND (i.activity_at,i.activity_unknown) IS DISTINCT FROM (v.activity_at,v.activity_unknown);
$$;
DROP FUNCTION library.owner_continue_support(integer, uuid, uuid);
ALTER TABLE library.owner_member_index DROP COLUMN continue_candidate;
CREATE INDEX owner_index_activity ON library.owner_member_index (route, account_id, activity_at DESC, subject_id) WHERE (activity_at IS NOT NULL);
ALTER TABLE library.owner_index_pin DROP COLUMN continue_roles;
