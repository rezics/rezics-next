-- migrate:up
-- Resolve SQL function bodies after their tables and peer routines are installed.
SET LOCAL check_function_bodies = false;

CREATE SCHEMA content;

CREATE FUNCTION content.advance_hosted_version_head() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.route IS DISTINCT FROM OLD.route OR
     NEW.catalogue_id IS DISTINCT FROM OLD.catalogue_id OR
     NEW.generation_id IS DISTINCT FROM OLD.generation_id OR
     NEW.generation_kind IS DISTINCT FROM OLD.generation_kind OR
     NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Hosted version identity is immutable' USING ERRCODE = '23514';
  END IF;

  IF NEW.retirement_claimed IS DISTINCT FROM OLD.retirement_claimed THEN
    IF OLD.retirement_claimed OR NOT NEW.retirement_claimed OR NEW.head_sequence<>OLD.head_sequence OR
       NOT EXISTS (
         SELECT 1 FROM content.hosted_version_candidate_cleanup cleanup
         JOIN content.hosted_publication_staging stage
           USING (route,catalogue_id,stage_id)
         JOIN content.hosted_publication_staging_seal seal
           USING (route,catalogue_id,stage_id)
         JOIN content.hosted_version_release_candidate candidate
           USING (route,catalogue_id,stage_id)
         WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
           AND cleanup.generation_id=OLD.generation_id AND cleanup.terminal_status IN ('expired','cancelled')
           AND cleanup.phase='nodes' AND NOT cleanup.cleanup_active AND cleanup.completed_at IS NULL
           AND cleanup.owner_epoch=stage.owner_epoch AND cleanup.owner_epoch=candidate.owner_epoch
           AND stage.initiator_account_id=candidate.initiator_account_id
           AND stage.mode=candidate.mode AND stage.mode IN ('whole','selection')
           AND stage.status=cleanup.terminal_status AND stage.sealed_at IS NOT NULL
           AND (stage.status='expired' OR stage.expires_at<=clock_timestamp())
           AND stage.source_revision_id=stage.expected_head_revision_id
           AND stage.source_revision_id=candidate.source_revision_id
           AND stage.expected_head_revision_id=candidate.expected_head_revision_id
           AND stage.expected_publication_id IS NOT DISTINCT FROM candidate.expected_publication_id
           AND stage.input_version=seal.input_version AND candidate.input_version=seal.input_version
           AND stage.candidate_count=seal.candidate_count
           AND candidate.source_candidate_count=seal.candidate_count
           AND stage.sealed_at=seal.sealed_at AND candidate.source_sealed_at=seal.sealed_at
           AND (stage.mode='whole' OR stage.input_frozen_version=stage.input_version)
           AND candidate.status='retiring' AND candidate.generation_id IS NULL
       ) THEN
      RAISE EXCEPTION 'Hosted version retirement claim is invalid' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.retirement_claimed OR NEW.head_sequence<>OLD.head_sequence+1 THEN
    RAISE EXCEPTION 'Hosted version head cannot advance after retirement or skip a sequence'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.advance_review_census_source_frontier() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  source_route integer;
BEGIN
  IF TG_OP='UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME='thread' THEN
    IF TG_OP='INSERT' AND NEW.kind<>'review' THEN RETURN NULL; END IF;
    IF TG_OP='DELETE' AND OLD.kind<>'review' THEN RETURN NULL; END IF;
    IF TG_OP='UPDATE' AND NEW.kind<>'review' AND OLD.kind<>'review' THEN RETURN NULL; END IF;
  ELSIF TG_TABLE_NAME='board' THEN
    IF TG_OP='INSERT' AND NEW.purpose<>'reviews' THEN RETURN NULL; END IF;
    IF TG_OP='DELETE' AND OLD.purpose<>'reviews' THEN RETURN NULL; END IF;
    IF TG_OP='UPDATE' AND NEW.purpose<>'reviews' AND OLD.purpose<>'reviews' THEN RETURN NULL; END IF;
  ELSIF TG_TABLE_NAME='post' THEN
    IF NOT EXISTS (
      SELECT 1 FROM content.thread t
      WHERE t.route=COALESCE(NEW.route,OLD.route)
        AND t.thread_id=COALESCE(NEW.thread_id,OLD.thread_id) AND t.kind='review'
        AND t.first_post_id=COALESCE(NEW.post_id,OLD.post_id)
    ) THEN RETURN NULL; END IF;
  END IF;
  source_route := COALESCE(NEW.route,OLD.route)/16*16;
  INSERT INTO content.review_census_source_frontier(route,revision) VALUES(source_route,1)
  ON CONFLICT(route) DO UPDATE SET revision=content.review_census_source_frontier.revision+1;
  IF TG_OP='UPDATE' AND OLD.route/16<>NEW.route/16 THEN
    INSERT INTO content.review_census_source_frontier(route,revision) VALUES(OLD.route/16*16,1)
    ON CONFLICT(route) DO UPDATE SET revision=content.review_census_source_frontier.revision+1;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION content.board_thread_active_rank(p_score integer, p_activity_at timestamp with time zone, p_at timestamp with time zone) RETURNS double precision
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT CASE
    WHEN p_activity_at < p_at - INTERVAL '7 days' THEN 0::double precision
    ELSE log(greatest(2::numeric, p_score::numeric + 2)::double precision)
      / power(greatest(0::double precision, extract(epoch FROM (p_at - p_activity_at)) / 3600.0) + 2.0, 1.8)
  END
$$;

CREATE FUNCTION content.bump_manuscript_revision_authority() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM core.bump_publication_authority(NEW.route / 16);
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.bump_reaction_liked_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_liked boolean := false;
  new_liked boolean := false;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_liked := OLD.target_kind = 'subject' AND OLD.kind IN ('like', 'love');
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_liked := NEW.target_kind = 'subject' AND NEW.kind IN ('like', 'love');
  END IF;
  IF TG_OP = 'UPDATE' AND
    ROW(OLD.route, OLD.actor_account_id, OLD.target_kind, OLD.target_route, OLD.target_id, OLD.kind)
      IS NOT DISTINCT FROM
    ROW(NEW.route, NEW.actor_account_id, NEW.target_kind, NEW.target_route, NEW.target_id, NEW.kind) THEN
    RETURN NULL;
  END IF;
  IF old_liked THEN
    INSERT INTO content.reaction_liked_version AS stored (route, actor_account_id, version)
    VALUES (OLD.route, OLD.actor_account_id, 1)
    ON CONFLICT (route, actor_account_id) DO UPDATE SET version = stored.version + 1;
  END IF;
  IF new_liked AND (NOT old_liked OR
    ROW(NEW.route, NEW.actor_account_id) IS DISTINCT FROM ROW(OLD.route, OLD.actor_account_id)) THEN
    INSERT INTO content.reaction_liked_version AS stored (route, actor_account_id, version)
    VALUES (NEW.route, NEW.actor_account_id, 1)
    ON CONFLICT (route, actor_account_id) DO UPDATE SET version = stored.version + 1;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION content.erase_community_poll_opening() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  WITH erased AS (
    UPDATE content.community_poll p SET question = NULL
    FROM content.thread t
    WHERE p.route = NEW.route AND p.thread_id = NEW.thread_id AND p.question IS NOT NULL
      AND t.route = NEW.route AND t.thread_id = NEW.thread_id AND t.first_post_id = NEW.post_id
    RETURNING p.route, p.thread_id
  )
  UPDATE content.community_poll_option o SET label = NULL, subject_id = NULL
  FROM erased p
  WHERE (o.route, o.thread_id) = (p.route, p.thread_id);
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_appeal_parties() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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

CREATE FUNCTION content.guard_author_item() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route,NEW.author_account_id,NEW.item_kind,NEW.item_id,NEW.thread_id,NEW.thread_kind,NEW.created_at)
       IS DISTINCT FROM ROW(OLD.route,OLD.author_account_id,OLD.item_kind,OLD.item_id,OLD.thread_id,OLD.thread_kind,OLD.created_at)
     OR (OLD.hosted_catalogue AND NOT NEW.hosted_catalogue)
     OR ROW(NEW.source_epoch,NEW.source_position)<ROW(OLD.source_epoch,OLD.source_position)
     OR (ROW(NEW.source_epoch,NEW.source_position)=ROW(OLD.source_epoch,OLD.source_position)
         AND NOT (
           (OLD.draft_state='unknown' AND NEW.draft_state<>'unknown')
           OR (NOT OLD.hosted_catalogue AND NEW.hosted_catalogue
             AND ROW(NEW.draft_state,NEW.draft_revision_id,NEW.draft_language)
               IS NOT DISTINCT FROM ROW(OLD.draft_state,OLD.draft_revision_id,OLD.draft_language))
         )) THEN
    RAISE EXCEPTION 'Author item identity, creation time and source watermark cannot regress' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_authored_field() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.author_account_id IS NULL THEN
      RAISE EXCEPTION 'Authored documents require an author at creation' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND OLD.author_account_id IS NOT NULL AND NEW.author_account_id IS NULL
     AND (to_jsonb(NEW)-'author_account_id')=(to_jsonb(OLD)-'author_account_id')
     AND EXISTS (SELECT FROM access.erasure e JOIN access.account a USING(route,account_id)
       WHERE e.route=get_byte(uuid_send(OLD.author_account_id),10)*256+get_byte(uuid_send(OLD.author_account_id),11)
         AND e.account_id=OLD.author_account_id AND a.state='deleted' AND a.authn_fenced AND e.version=1) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Authored document identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.id, NEW.subject, NEW.anchor, NEW.candidate, NEW.revision, NEW.author_account_id, NEW.body_sha256,
         NEW.licence, NEW.language, NEW.recorded_xid, NEW.recorded_at)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.id, OLD.subject, OLD.anchor, OLD.candidate, OLD.revision, OLD.author_account_id, OLD.body_sha256,
         OLD.licence, OLD.language, OLD.recorded_xid, OLD.recorded_at)
     OR OLD.availability <> 'available' OR NEW.availability <> 'erased' OR NEW.body IS NOT NULL THEN
    RAISE EXCEPTION 'Authored documents are immutable except explicit erasure' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_authored_field_purge() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Authored field purge source binding is immutable' USING ERRCODE = '23514';
END;
$$;

-- Native opening changes precede relay admission. One replaceable ticket on the
-- Thread home covers all its original Subjects, including a transition to none.
CREATE FUNCTION content.queue_realm_subject_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  item record;
  opening record;
  edited boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN item := OLD; ELSE item := NEW; END IF;
  IF TG_TABLE_NAME = 'thread' THEN
    IF TG_OP = 'UPDATE' AND ROW(OLD.visibility, OLD.availability, OLD.published_at)
        IS NOT DISTINCT FROM ROW(NEW.visibility, NEW.availability, NEW.published_at) THEN
      RETURN NULL;
    END IF;
    opening := item;
    edited := TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.published_at IS NOT NULL);
  ELSE
    SELECT t.* INTO opening FROM content.thread t
    WHERE t.route = item.route AND t.thread_id = item.thread_id AND t.first_post_id = item.post_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF TG_TABLE_NAME = 'revision' THEN
      IF NOT EXISTS (
        SELECT 1 FROM content.post p WHERE p.route = item.route AND p.thread_id = item.thread_id
          AND p.post_id = item.post_id AND p.head_revision_id = item.revision_id
      ) THEN RETURN NULL; END IF;
    END IF;
    edited := true;
  END IF;
  IF opening.video_comment OR opening.publication_place_id = '00000000-0000-8000-8000-000000000000'::uuid
     OR (opening.published_at IS NULL AND opening.visibility = 'draft') THEN
    RETURN NULL;
  END IF;
  INSERT INTO content.realm_subject_pending AS work
    (route, thread_id, realm_id, board_id, published_at, edited)
  VALUES (opening.route, opening.thread_id, opening.publication_place_id, opening.board_id,
          COALESCE(opening.published_at, '-infinity'), edited)
  ON CONFLICT (route, thread_id) DO UPDATE SET ticket = EXCLUDED.ticket,
    published_at = EXCLUDED.published_at, edited = work.edited OR EXCLUDED.edited;
  RETURN NULL;
END;
$$;

-- The authoritative write creates (or supersedes) exactly one native repair ticket.
-- A delayed receiver can acknowledge only the ticket it actually observed.
CREATE FUNCTION content.queue_classification_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  item record;
BEGIN
  IF TG_OP = 'DELETE' THEN item := OLD; ELSE item := NEW; END IF;
  IF item.video_comment OR item.kind <> 'discussion' OR item.publication_place_id = '00000000-0000-8000-8000-000000000000'::uuid THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND
     ROW(OLD.classification_revision, OLD.classification_choices, OLD.visibility, OLD.availability, OLD.published_at)
       IS NOT DISTINCT FROM
     ROW(NEW.classification_revision, NEW.classification_choices, NEW.visibility, NEW.availability, NEW.published_at) THEN
    RETURN NULL;
  END IF;
  IF NOT ((TG_OP <> 'INSERT' AND OLD.visibility = 'published' AND OLD.availability = 'available')
       OR (TG_OP <> 'DELETE' AND NEW.visibility = 'published' AND NEW.availability = 'available')) THEN
    RETURN NULL;
  END IF;
  INSERT INTO content.classification_pending(route, board_id, thread_id, source)
  VALUES (item.route, item.board_id, item.thread_id, true)
  ON CONFLICT (route, board_id, thread_id, source) DO UPDATE SET ticket = EXCLUDED.ticket;
  RETURN NULL;
END;
$$;

-- This includes out-of-band damage at an unchanged Thread revision. Take the
-- existing ticket lock even on conflict so a racing repair cannot lose a change.
CREATE FUNCTION content.queue_classification_projection() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  item record;
BEGIN
  IF TG_OP = 'UPDATE' AND
     ROW(NEW.route, NEW.board_id, NEW.thread_id) IS DISTINCT FROM ROW(OLD.route, OLD.board_id, OLD.thread_id) THEN
    RAISE EXCEPTION 'Classification locator identity is immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN item := OLD; ELSE item := NEW; END IF;
  INSERT INTO content.classification_pending AS work(route, board_id, thread_id, source, dirty)
  VALUES (item.route, item.board_id, item.thread_id, false, true)
  ON CONFLICT (route, board_id, thread_id, source) DO UPDATE SET dirty = true WHERE NOT work.dirty;
  RETURN NULL;
END;
$$;

-- The census revision also moves for unrelated openings. Track only changes
-- to each ordered, active original-Subject discussion stream on its Realm home.
CREATE FUNCTION content.track_classification_link() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  first_publication boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND
     ROW(OLD.route, OLD.realm_id, OLD.board_id, OLD.original_id, OLD.thread_id, OLD.thread_published_at,
         OLD.kind, OLD.active, OLD.opening_id, OLD.revision_id)
       IS NOT DISTINCT FROM
     ROW(NEW.route, NEW.realm_id, NEW.board_id, NEW.original_id, NEW.thread_id, NEW.thread_published_at,
         NEW.kind, NEW.active, NEW.opening_id, NEW.revision_id) THEN
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.active AND OLD.kind = 'discussion' AND OLD.thread_published_at IS NOT NULL AND
     (TG_OP = 'DELETE' OR NOT NEW.active OR NEW.kind <> 'discussion' OR NEW.thread_published_at IS NULL OR
      ROW(OLD.route, OLD.realm_id, OLD.board_id, OLD.original_id)
        IS DISTINCT FROM ROW(NEW.route, NEW.realm_id, NEW.board_id, NEW.original_id)) THEN
    UPDATE content.classification_link_generation SET continuation = gen_random_uuid()
    WHERE route = OLD.route AND realm_id = OLD.realm_id AND board_id = OLD.board_id AND original_id = OLD.original_id;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.active AND NEW.kind = 'discussion' AND NEW.thread_published_at IS NOT NULL THEN
    -- A structural census can precede first publication of a draft.
    first_publication := TG_OP = 'INSERT' OR OLD.thread_published_at IS NULL;
    INSERT INTO content.classification_link_generation AS prior
      (route, realm_id, board_id, original_id, high_published_at, high_thread_id)
    VALUES (NEW.route, NEW.realm_id, NEW.board_id, NEW.original_id, NEW.thread_published_at, NEW.thread_id)
    ON CONFLICT (route, realm_id, board_id, original_id) DO UPDATE SET
      continuation = CASE WHEN first_publication AND
        (EXCLUDED.high_published_at, EXCLUDED.high_thread_id) > (prior.high_published_at, prior.high_thread_id)
        THEN prior.continuation ELSE gen_random_uuid() END,
      high_published_at = greatest(prior.high_published_at, EXCLUDED.high_published_at),
      high_thread_id = CASE WHEN
        (EXCLUDED.high_published_at, EXCLUDED.high_thread_id) > (prior.high_published_at, prior.high_thread_id)
        THEN EXCLUDED.high_thread_id ELSE prior.high_thread_id END;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION content.guard_board_thread() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route, NEW.board_id, NEW.thread_id, NEW.created_at)
     IS DISTINCT FROM ROW(OLD.route, OLD.board_id, OLD.thread_id, OLD.created_at)
     OR ROW(NEW.source_epoch, NEW.source_position) < ROW(OLD.source_epoch, OLD.source_position)
     OR (ROW(NEW.source_epoch, NEW.source_position) = ROW(OLD.source_epoch, OLD.source_position)
         AND NEW.source_revision_id IS DISTINCT FROM OLD.source_revision_id)
     OR NEW.last_activity_at < OLD.last_activity_at THEN
    RAISE EXCEPTION 'Board candidate identity, activity and source watermark cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_edition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Edition identity must survive unpublication' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.edition_id, NEW.creator_account_id, NEW.thread_id, NEW.post_id, NEW.revision_id,
         NEW.body_sha256, NEW.licence, NEW.target_subject_id, NEW.recorded_transaction_id, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.edition_id, OLD.creator_account_id, OLD.thread_id, OLD.post_id, OLD.revision_id,
         OLD.body_sha256, OLD.licence, OLD.target_subject_id, OLD.recorded_transaction_id, OLD.created_at)
     OR NOT ((OLD.state = 'draft' AND NEW.state = 'published')
          OR (OLD.state = 'published' AND NEW.state = 'unpublished'))
     OR NEW.security_revision <> OLD.security_revision + 1 THEN
    RAISE EXCEPTION 'Edition binding is immutable and unpublication is terminal' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_edition_publication() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Edition publication provenance is immutable' USING ERRCODE = '23514';
END;
$$;

CREATE FUNCTION content.guard_hosted_candidate_checkpoint_claim() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  target_generation uuid;
  claimed boolean;
  authority text;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF OLD.generation_id IS DISTINCT FROM NEW.generation_id THEN
      IF OLD.generation_id IS NULL OR NEW.generation_id IS NOT NULL
         OR OLD.status NOT IN ('building','sealed') OR NEW.status<>'retiring'
         OR NEW.mode IS DISTINCT FROM OLD.mode
         OR OLD.mode NOT IN ('whole','selection')
         OR NEW.owner_epoch IS DISTINCT FROM OLD.owner_epoch
         OR NEW.route IS DISTINCT FROM OLD.route OR NEW.catalogue_id IS DISTINCT FROM OLD.catalogue_id
         OR NEW.stage_id IS DISTINCT FROM OLD.stage_id
         OR (to_jsonb(NEW)-'generation_id'-'status'-'updated_at')
              IS DISTINCT FROM (to_jsonb(OLD)-'generation_id'-'status'-'updated_at') THEN
        RAISE EXCEPTION 'Hosted release candidate generation identity is immutable' USING ERRCODE='23514';
      END IF;
      SELECT generation.retirement_claimed INTO claimed
      FROM content.hosted_tree_generation generation
      WHERE generation.route=OLD.route AND generation.catalogue_id=OLD.catalogue_id
        AND generation.generation_id=OLD.generation_id
      FOR UPDATE;
      IF NOT FOUND OR claimed IS DISTINCT FROM false OR NOT EXISTS (
        SELECT 1
        FROM content.hosted_version_candidate_cleanup cleanup
        JOIN content.hosted_publication_staging stage
          USING (route,catalogue_id,stage_id)
        JOIN content.hosted_publication_staging_seal seal
          USING (route,catalogue_id,stage_id)
        WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
          AND cleanup.stage_id=OLD.stage_id AND cleanup.generation_id=OLD.generation_id
          AND cleanup.owner_epoch=OLD.owner_epoch AND cleanup.terminal_status IN ('expired','cancelled')
          AND cleanup.phase='nodes' AND NOT cleanup.cleanup_active AND cleanup.completed_at IS NULL
          AND stage.initiator_account_id=OLD.initiator_account_id
          AND stage.owner_epoch=OLD.owner_epoch AND stage.mode=OLD.mode
          AND stage.status=cleanup.terminal_status AND stage.sealed_at IS NOT NULL
          AND (stage.status='expired' OR stage.expires_at<=clock_timestamp())
          AND stage.source_revision_id=stage.expected_head_revision_id
          AND stage.source_revision_id=OLD.source_revision_id
          AND stage.expected_head_revision_id=OLD.expected_head_revision_id
          AND stage.expected_publication_id IS NOT DISTINCT FROM OLD.expected_publication_id
          AND stage.input_version=seal.input_version AND OLD.input_version=seal.input_version
          AND stage.candidate_count=seal.candidate_count
          AND OLD.source_candidate_count=seal.candidate_count
          AND stage.sealed_at=seal.sealed_at AND OLD.source_sealed_at=seal.sealed_at
          AND (stage.mode='whole' OR stage.input_frozen_version=stage.input_version)
      ) THEN
        RAISE EXCEPTION 'Hosted release candidate retirement requires its terminal source claim' USING ERRCODE='23514';
      END IF;
      RETURN NEW;
    END IF;

    IF OLD.generation_id IS NULL THEN
      authority := current_setting('content.hosted_version_candidate_cleanup',true);
      IF OLD.status='retiring' AND NEW.status='reclaimed'
         AND (to_jsonb(NEW)-'status'-'updated_at') IS NOT DISTINCT FROM
             (to_jsonb(OLD)-'status'-'updated_at') THEN
        SELECT generation_id INTO target_generation
        FROM content.hosted_version_candidate_cleanup cleanup
        WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
          AND cleanup.stage_id=OLD.stage_id AND cleanup.owner_epoch=OLD.owner_epoch
          AND cleanup.terminal_status IN ('expired','cancelled') AND cleanup.phase='generation'
          AND cleanup.cleanup_active AND cleanup.completed_at IS NULL
          AND authority=format('%s:%s:%s:%s',cleanup.route,cleanup.catalogue_id,
                               cleanup.stage_id,cleanup.generation_id);
        IF target_generation IS NOT NULL THEN
          SELECT generation.retirement_claimed INTO claimed
          FROM content.hosted_tree_generation generation
          WHERE generation.route=OLD.route AND generation.catalogue_id=OLD.catalogue_id
            AND generation.generation_id=target_generation
          FOR UPDATE;
          IF FOUND AND claimed THEN
            RETURN NEW;
          END IF;
        END IF;
      END IF;
      RAISE EXCEPTION 'Retired hosted release candidate checkpoint is immutable' USING ERRCODE='23514';
    END IF;
  END IF;

  IF NEW.generation_id IS NULL THEN
    RAISE EXCEPTION 'Hosted checkpoint requires a generation identity' USING ERRCODE='23514';
  END IF;
  SELECT generation.retirement_claimed INTO claimed
  FROM content.hosted_tree_generation generation
  WHERE generation.route=NEW.route AND generation.catalogue_id=NEW.catalogue_id
    AND generation.generation_id=NEW.generation_id
  FOR UPDATE;
  IF claimed THEN
    RAISE EXCEPTION 'Hosted candidate generation cannot receive another checkpoint' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_hosted_candidate_generation_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  authority text;
BEGIN
  authority := current_setting('content.hosted_version_candidate_cleanup',true);
  IF OLD.retirement_claimed AND EXISTS (
    SELECT 1 FROM content.hosted_version_candidate_cleanup cleanup
    WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
      AND cleanup.generation_id=OLD.generation_id AND cleanup.cleanup_active
      AND cleanup.completed_at IS NULL
      AND authority=cleanup.route::text||':'||cleanup.catalogue_id::text||':'||cleanup.stage_id::text||':'||cleanup.generation_id::text
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Hosted version generation deletion requires its exact cleanup claim' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION content.guard_hosted_candidate_revision_claim() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  claimed boolean;
BEGIN
  IF NEW.generation_kind <> 'candidate' THEN
    RETURN NEW;
  END IF;
  SELECT generation.retirement_claimed INTO claimed
  FROM content.hosted_tree_generation generation
  WHERE generation.route=NEW.route AND generation.catalogue_id=NEW.catalogue_id
    AND generation.generation_id=NEW.generation_id
  FOR UPDATE;
  IF claimed THEN
    RAISE EXCEPTION 'Hosted candidate generation is being retired' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_hosted_chapter_purchase_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A Hosted chapter purchase binding retains its revision lineage' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.revision <> 1 OR NEW.withdrawn THEN
      RAISE EXCEPTION 'Invalid initial Hosted chapter purchase binding' USING ERRCODE = '23514';
    END IF;
  ELSIF (NEW.route, NEW.benefit_id, NEW.benefit_kind) IS DISTINCT FROM
        (OLD.route, OLD.benefit_id, OLD.benefit_kind)
      OR NEW.revision <> OLD.revision + 1
      OR (OLD.benefit_kind = 'content-edition' AND
          (NEW.thread_id, NEW.post_id, NEW.body_revision_id, NEW.body_sha256)
          IS DISTINCT FROM (OLD.thread_id, OLD.post_id, OLD.body_revision_id, OLD.body_sha256))
  THEN
    RAISE EXCEPTION 'A Hosted chapter purchase binding requires an exact next revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_hosted_language_namespace() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.state<>'open' OR NEW.publication_id IS NOT NULL THEN
      RAISE EXCEPTION 'Hosted language namespaces start private' USING ERRCODE='23514';
    END IF;
    IF NOT content.lock_hosted_language_opening(NEW.route,NEW.catalogue_id,false) THEN
      RAISE EXCEPTION 'Hosted language preparation requires current native authority' USING ERRCODE='23514';
    END IF;
    IF NEW.stage_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM content.hosted_publication_staging s
      WHERE s.route=NEW.route AND s.catalogue_id=NEW.catalogue_id AND s.stage_id=NEW.stage_id
        AND s.status NOT IN ('cancelled','expired','failed','sealed') AND s.sealed_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Hosted language preparation source is terminal' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN
    IF OLD.state='published' THEN
      RAISE EXCEPTION 'Published hosted language snapshots are immutable' USING ERRCODE='23514';
    END IF;
    IF OLD.stage_id IS NULL OR NOT content.hosted_language_cleanup_allowed(OLD.route,OLD.catalogue_id,OLD.stage_id)
       OR EXISTS (SELECT 1 FROM content.hosted_chapter_language_snapshot s
                  WHERE s.route=OLD.route AND s.catalogue_id=OLD.catalogue_id
                    AND s.namespace_id=OLD.namespace_id LIMIT 1) THEN
      RAISE EXCEPTION 'Private hosted namespaces require bounded native cleanup' USING ERRCODE='23514';
    END IF;
    RETURN OLD;
  END IF;
  IF ROW(NEW.route,NEW.catalogue_id,NEW.namespace_id) IS DISTINCT FROM
     ROW(OLD.route,OLD.catalogue_id,OLD.namespace_id) OR OLD.state='published' THEN
    RAISE EXCEPTION 'Hosted language namespace identity is immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.state='open' AND NEW.state='sealed'
     AND NEW.stage_id IS NOT DISTINCT FROM OLD.stage_id AND NEW.publication_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF OLD.state='sealed' AND NEW.state='published' AND NEW.stage_id IS NULL
     AND EXISTS (SELECT 1 FROM content.hosted_structure_revision r
                 WHERE r.route=OLD.route AND r.catalogue_id=OLD.catalogue_id
                   AND r.revision_id=NEW.publication_id AND r.kind='publication') THEN
    IF content.lock_hosted_language_opening(OLD.route,OLD.catalogue_id,false) THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Hosted language namespace transition is not admitted' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION content.guard_hosted_language_title() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE namespace_state text; namespace_stage uuid;
BEGIN
  IF TG_OP='DELETE' THEN
    -- Only a private namespace's parent cascade may remove snapshot payloads.
    IF TG_TABLE_NAME='hosted_chapter_language_snapshot' THEN
      SELECT n.state,n.stage_id INTO namespace_state,namespace_stage
      FROM content.hosted_chapter_language_namespace n
      WHERE n.route=OLD.route AND n.catalogue_id=OLD.catalogue_id AND n.namespace_id=OLD.namespace_id;
      IF namespace_state IN ('open','sealed') AND namespace_stage IS NOT NULL
         AND content.hosted_language_cleanup_allowed(OLD.route,OLD.catalogue_id,namespace_stage) THEN
        RETURN OLD;
      END IF;
    END IF;
    RAISE EXCEPTION 'Hosted language identities are immutable' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NOT content.lock_hosted_language_opening(NEW.route,NEW.catalogue_id,false) OR NEW.title_redacted THEN
      RAISE EXCEPTION 'Hosted language insertion requires current native authority' USING ERRCODE='23514';
    END IF;
    IF TG_TABLE_NAME='hosted_chapter_language_snapshot' THEN
      SELECT state,stage_id INTO namespace_state,namespace_stage FROM content.hosted_chapter_language_namespace
        WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id AND namespace_id=NEW.namespace_id FOR UPDATE;
      IF namespace_state IS DISTINCT FROM 'open' THEN
        RAISE EXCEPTION 'Hosted language snapshot is sealed' USING ERRCODE='23514';
      END IF;
      IF namespace_stage IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM content.hosted_publication_staging s
        WHERE s.route=NEW.route AND s.catalogue_id=NEW.catalogue_id AND s.stage_id=namespace_stage
          AND s.status NOT IN ('cancelled','expired','failed','sealed') AND s.sealed_at IS NULL
      ) THEN
        RAISE EXCEPTION 'Hosted language snapshot source is terminal' USING ERRCODE='23514';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.title_redacted OR OLD.title IS NULL OR NOT NEW.title_redacted OR NEW.title IS NOT NULL
     OR (to_jsonb(NEW)-'title'-'title_redacted') IS DISTINCT FROM
        (to_jsonb(OLD)-'title'-'title_redacted') THEN
    RAISE EXCEPTION 'Hosted language payload permits only one-way title redaction' USING ERRCODE='23514';
  END IF;
  IF NOT content.lock_hosted_language_opening(OLD.route,OLD.catalogue_id,true) THEN
    RAISE EXCEPTION 'Hosted language redaction requires terminal native authority' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='hosted_chapter_language_snapshot' THEN
    SELECT state INTO namespace_state FROM content.hosted_chapter_language_namespace
      WHERE route=OLD.route AND catalogue_id=OLD.catalogue_id AND namespace_id=OLD.namespace_id FOR UPDATE;
    IF namespace_state IS DISTINCT FROM 'open' AND namespace_state IS DISTINCT FROM 'sealed' THEN
      RAISE EXCEPTION 'Published hosted language titles are immutable' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_hosted_publication_staging_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (to_jsonb(NEW) - 'status' - 'input_version' - 'input_count' - 'input_frozen_version'
        - 'input_frontier' - 'settled_input_count' - 'candidate_count' - 'duplicate_input_count'
        - 'unknown_input_count' - 'target_observation_count' - 'source_frontier' - 'source_exhausted'
        - 'language_occurrence_count'
        - 'closure_frontier' - 'closure_checked_count' - 'closure_missing_count' - 'failure' - 'sealed_at')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'status' - 'input_version' - 'input_count' - 'input_frozen_version'
        - 'input_frontier' - 'settled_input_count' - 'candidate_count' - 'duplicate_input_count'
        - 'unknown_input_count' - 'target_observation_count' - 'source_frontier' - 'source_exhausted'
        - 'language_occurrence_count'
        - 'closure_frontier' - 'closure_checked_count' - 'closure_missing_count' - 'failure' - 'sealed_at') THEN
    RAISE EXCEPTION 'Hosted publication staging binding is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_hosted_publication_staging_cleanup_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE stage_status text; stage_epoch bigint; stage_sealed_at timestamptz;
BEGIN
  SELECT status,owner_epoch,sealed_at INTO stage_status,stage_epoch,stage_sealed_at
  FROM content.hosted_publication_staging
  WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id AND stage_id=NEW.stage_id
  FOR UPDATE;
  IF NOT FOUND OR stage_epoch IS DISTINCT FROM NEW.owner_epoch
     OR stage_status IS DISTINCT FROM NEW.terminal_status
     OR stage_status NOT IN ('cancelled','expired','failed')
     OR stage_sealed_at IS NOT NULL
     OR NEW.phase <> 'candidate' OR NEW.candidate_frontier <> -1 OR NEW.input_frontier <> -1
     OR NEW.target_source_key IS NOT NULL OR NEW.deleted_row_count <> 0
     OR NEW.cleanup_active OR NEW.completed_at IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM content.hosted_publication_staging_seal
       WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id AND stage_id=NEW.stage_id
     ) THEN
    RAISE EXCEPTION 'Hosted publication cleanup requires the exact unsealed terminal stage'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_hosted_publication_staging_cleanup_progress() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE stage_status text; stage_epoch bigint; stage_sealed_at timestamptz; authority text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Hosted publication cleanup progress is durable' USING ERRCODE = '23514';
  END IF;
  IF (to_jsonb(NEW) - 'phase' - 'candidate_frontier' - 'input_frontier' - 'target_source_key'
        - 'target_document_id' - 'target_revision_id' - 'target_sha256' - 'deleted_row_count'
        - 'cleanup_active' - 'completed_at')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'phase' - 'candidate_frontier' - 'input_frontier' - 'target_source_key'
        - 'target_document_id' - 'target_revision_id' - 'target_sha256' - 'deleted_row_count'
        - 'cleanup_active' - 'completed_at') THEN
    RAISE EXCEPTION 'Hosted publication cleanup binding is immutable' USING ERRCODE = '23514';
  END IF;
  authority := current_setting('content.hosted_publication_staging_cleanup', true);
  IF authority IS DISTINCT FROM format('%s:%s:%s:%s',OLD.route,OLD.catalogue_id,OLD.stage_id,OLD.owner_epoch)
     OR (OLD.cleanup_active AND NEW.cleanup_active)
     OR (NOT OLD.cleanup_active AND NOT NEW.cleanup_active)
     OR (NOT OLD.cleanup_active AND (
       NEW.phase IS DISTINCT FROM OLD.phase
       OR NEW.candidate_frontier IS DISTINCT FROM OLD.candidate_frontier
       OR NEW.input_frontier IS DISTINCT FROM OLD.input_frontier
       OR NEW.target_source_key IS DISTINCT FROM OLD.target_source_key
       OR NEW.target_document_id IS DISTINCT FROM OLD.target_document_id
       OR NEW.target_revision_id IS DISTINCT FROM OLD.target_revision_id
       OR NEW.target_sha256 IS DISTINCT FROM OLD.target_sha256
       OR NEW.deleted_row_count IS DISTINCT FROM OLD.deleted_row_count
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
     ))
     OR (OLD.cleanup_active AND (
       CASE NEW.phase WHEN 'candidate' THEN 0 WHEN 'input' THEN 1 WHEN 'target' THEN 2 ELSE 3 END
         < CASE OLD.phase WHEN 'candidate' THEN 0 WHEN 'input' THEN 1 WHEN 'target' THEN 2 ELSE 3 END
       OR NEW.candidate_frontier < OLD.candidate_frontier
       OR NEW.input_frontier < OLD.input_frontier
       OR NEW.deleted_row_count < OLD.deleted_row_count
       OR (OLD.target_source_key IS NOT NULL AND NEW.target_source_key IS NULL)
       OR (OLD.target_source_key IS NOT NULL AND NEW.target_source_key IS NOT NULL AND
         ROW(NEW.target_source_key,NEW.target_document_id,NEW.target_revision_id,NEW.target_sha256) <
         ROW(OLD.target_source_key,OLD.target_document_id,OLD.target_revision_id,OLD.target_sha256))
     )) THEN
    RAISE EXCEPTION 'Hosted publication cleanup progress requires its exact active step'
      USING ERRCODE = '23514';
  END IF;
  SELECT status,owner_epoch,sealed_at INTO stage_status,stage_epoch,stage_sealed_at
  FROM content.hosted_publication_staging
  WHERE route=OLD.route AND catalogue_id=OLD.catalogue_id AND stage_id=OLD.stage_id
  FOR UPDATE;
  IF NOT FOUND OR stage_status IS DISTINCT FROM OLD.terminal_status
     OR stage_epoch IS DISTINCT FROM OLD.owner_epoch
     OR stage_status NOT IN ('cancelled','expired','failed')
     OR stage_sealed_at IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM content.hosted_publication_staging_seal
       WHERE route=OLD.route AND catalogue_id=OLD.catalogue_id AND stage_id=OLD.stage_id
     ) THEN
    RAISE EXCEPTION 'Hosted publication cleanup lost its terminal stage authority'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_hosted_publication_staging_fact() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE authority text;
BEGIN
  authority := current_setting('content.hosted_publication_staging_cleanup', true);
  IF TG_OP = 'DELETE'
     AND TG_TABLE_SCHEMA = 'content'
     AND TG_TABLE_NAME IN ('hosted_publication_staging_input',
                           'hosted_publication_staging_candidate',
                           'hosted_publication_staging_target')
     AND EXISTS (
       SELECT 1
       FROM content.hosted_publication_staging_cleanup cleanup
       JOIN content.hosted_publication_staging stage
         USING (route,catalogue_id,stage_id)
       WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
         AND cleanup.stage_id=OLD.stage_id
         AND cleanup.owner_epoch=stage.owner_epoch
         AND cleanup.terminal_status=stage.status
         AND cleanup.cleanup_active
         AND stage.status IN ('cancelled','expired','failed')
         AND stage.sealed_at IS NULL
         AND authority = format('%s:%s:%s:%s',cleanup.route,cleanup.catalogue_id,
                                cleanup.stage_id,cleanup.owner_epoch)
         AND NOT EXISTS (
           SELECT 1 FROM content.hosted_publication_staging_seal seal
           WHERE seal.route=cleanup.route AND seal.catalogue_id=cleanup.catalogue_id
             AND seal.stage_id=cleanup.stage_id
         )
     ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Hosted publication staging facts are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE FUNCTION content.guard_hosted_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Hosted occurrence identities and snapshots are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE FUNCTION content.guard_hosted_version_rows() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  authority text;
  before_payload jsonb;
  after_payload jsonb;
  payload_column text;
BEGIN
  -- Candidate retirement retains its independent exact cleanup claim and deletion authority.
  IF TG_OP='DELETE' THEN
    authority := current_setting('content.hosted_version_candidate_cleanup',true);
    IF EXISTS (
      SELECT 1
      FROM content.hosted_version_candidate_cleanup cleanup
      JOIN content.hosted_tree_generation generation
        USING (route,catalogue_id,generation_id)
      WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
        AND cleanup.generation_id=OLD.generation_id AND generation.retirement_claimed
        AND cleanup.cleanup_active AND cleanup.completed_at IS NULL
        AND authority=cleanup.route::text||':'||cleanup.catalogue_id::text||':'||cleanup.stage_id::text||':'||cleanup.generation_id::text
    ) THEN
      RETURN OLD;
    END IF;
  END IF;

  IF TG_OP='INSERT' THEN
    IF NEW.title_redacted THEN
      RAISE EXCEPTION 'Hosted ordered title tombstones require an existing title' USING ERRCODE='23514';
    END IF;
    -- Serialize all new payload rows against the native terminal marker.
    IF EXISTS (
      SELECT FROM content.hosted_catalogue
      WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id AND thread_id IS NULL
    ) THEN
      PERFORM 1 FROM content.manuscript opening
      WHERE opening.route=NEW.route AND opening.catalogue_id=NEW.catalogue_id
        AND opening.document_id=NEW.catalogue_id AND opening.availability='available' AND NOT opening.author_erased AND opening.visibility<>'taken_down'
      FOR SHARE OF opening;
    ELSE
      PERFORM 1 FROM content.hosted_catalogue catalogue
      JOIN content.post post
        ON post.route=catalogue.route AND post.post_id=catalogue.catalogue_id AND post.thread_id=catalogue.thread_id
      WHERE catalogue.route=NEW.route AND catalogue.catalogue_id=NEW.catalogue_id
        AND NOT ((post.availability='erased' AND post.purge_started_at IS NOT NULL)
          OR (post.availability='available' AND post.visibility='published' AND post.author_erased))
      FOR SHARE OF post;
    END IF;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Hosted ordered payload cannot be inserted after terminal authority' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP='UPDATE' AND TG_TABLE_NAME IN ('hosted_occurrence_state_version','hosted_order_node_version') THEN
    payload_column := CASE WHEN TG_TABLE_NAME='hosted_occurrence_state_version' THEN 'occurrence_state' ELSE 'node_state' END;
    before_payload := to_jsonb(OLD)->payload_column;
    after_payload := to_jsonb(NEW)->payload_column;
    IF OLD.title_redacted OR NOT NEW.title_redacted
      OR after_payload IS NOT DISTINCT FROM before_payload
      OR after_payload IS DISTINCT FROM content.redact_hosted_ordered_title(before_payload,TG_TABLE_NAME='hosted_order_node_version')
      OR (to_jsonb(NEW)-payload_column-'title_redacted') IS DISTINCT FROM
         (to_jsonb(OLD)-payload_column-'title_redacted') THEN
      RAISE EXCEPTION 'Hosted ordered payload permits only one-way title redaction' USING ERRCODE='23514';
    END IF;
    IF EXISTS (
      SELECT FROM content.hosted_catalogue
      WHERE route=OLD.route AND catalogue_id=OLD.catalogue_id AND thread_id IS NULL
    ) THEN
      PERFORM 1 FROM content.manuscript opening
      WHERE opening.route=OLD.route AND opening.catalogue_id=OLD.catalogue_id
        AND opening.document_id=OLD.catalogue_id AND opening.author_erased AND opening.availability='erased'
      FOR UPDATE OF opening;
    ELSE
      PERFORM 1 FROM content.hosted_catalogue catalogue
      JOIN content.post post
        ON post.route=catalogue.route AND post.post_id=catalogue.catalogue_id AND post.thread_id=catalogue.thread_id
      WHERE catalogue.route=OLD.route AND catalogue.catalogue_id=OLD.catalogue_id
        AND ((post.availability='erased' AND post.purge_started_at IS NOT NULL)
          OR (post.availability='available' AND post.visibility='published' AND post.author_erased))
      FOR UPDATE OF post;
    END IF;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Hosted ordered title disposition requires terminal native authority' USING ERRCODE='23514';
    END IF;
    PERFORM 1 FROM content.hosted_tree_generation generation
    WHERE generation.route=OLD.route AND generation.catalogue_id=OLD.catalogue_id AND generation.generation_id=OLD.generation_id
    FOR UPDATE;
    IF NOT FOUND OR EXISTS (
      SELECT 1 FROM content.hosted_version_revision revision
      WHERE revision.route=OLD.route AND revision.catalogue_id=OLD.catalogue_id
        AND revision.generation_id=OLD.generation_id AND revision.revision_kind='publication'
      LIMIT 1
    ) THEN
      RAISE EXCEPTION 'Published hosted ordered labels are immutable' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Hosted version rows are append only' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION content.guard_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  column_name text;
BEGIN
  FOREACH column_name IN ARRAY TG_ARGV LOOP
    IF to_jsonb(NEW) -> column_name IS DISTINCT FROM to_jsonb(OLD) -> column_name THEN
      RAISE EXCEPTION 'Content identity and containment are immutable' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  IF NEW.security_revision < OLD.security_revision
     OR (NEW.visibility IS DISTINCT FROM OLD.visibility AND NEW.security_revision <= OLD.security_revision) THEN
    RAISE EXCEPTION 'Visibility changes require an increasing security revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_imported_field() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Imported document identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.id, NEW.subject, NEW.candidate, NEW.revision, NEW.body_sha256, NEW.source, NEW.rights,
         NEW.language, NEW.recorded_xid, NEW.recorded_at)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.id, OLD.subject, OLD.candidate, OLD.revision, OLD.body_sha256, OLD.source, OLD.rights,
         OLD.language, OLD.recorded_xid, OLD.recorded_at)
     OR OLD.availability <> 'available' OR NEW.availability <> 'erased' OR NEW.body IS NOT NULL THEN
    RAISE EXCEPTION 'Imported documents are immutable except explicit erasure' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_knowledge_account_fence() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.account_erased THEN RAISE EXCEPTION 'Knowledge erasure requires existing native ownership' USING ERRCODE='23514'; END IF;
    IF TG_TABLE_NAME='knowledge_document' THEN
      PERFORM 1 FROM content.knowledge_notebook n
      WHERE n.route=NEW.route AND n.notebook_id=NEW.notebook_id AND NOT n.account_erased FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Knowledge notebook is terminal' USING ERRCODE='23514'; END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.account_erased AND NOT NEW.account_erased THEN
    RAISE EXCEPTION 'Knowledge account disposition is irreversible' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='knowledge_notebook' AND OLD.account_erased AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Knowledge notebook disposition is terminal' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='knowledge_document' AND OLD.account_erased THEN
    IF (OLD.notebook_id IS NULL AND NEW.notebook_id IS NOT NULL)
      OR NEW.lifecycle_generation<OLD.lifecycle_generation
      OR OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL AND NEW.purge_started_at IS NULL
      OR (NEW.notebook_id IS NOT NULL AND NEW.notebook_id IS DISTINCT FROM OLD.notebook_id)
      OR NEW.head_revision_id IS DISTINCT FROM OLD.head_revision_id AND NEW.head_revision_id IS NOT NULL
      OR NEW.current_publication_id IS DISTINCT FROM OLD.current_publication_id AND NEW.current_publication_id IS NOT NULL
      OR OLD.purge_started_at IS NOT NULL AND NEW.purge_started_at IS NULL
      OR OLD.purge_completed AND NOT NEW.purge_completed
      OR NEW.retained_public_generation IS DISTINCT FROM OLD.retained_public_generation AND NEW.retained_public_generation IS NOT NULL THEN
      RAISE EXCEPTION 'Knowledge account disposition cannot restore private or public state' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_knowledge_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source content.knowledge_document%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME='knowledge_structure_revision' THEN
    IF TG_OP='DELETE' AND EXISTS (
      SELECT 1 FROM content.knowledge_notebook n WHERE n.route=OLD.route AND n.notebook_id=OLD.notebook_id AND n.account_erased
    ) THEN RETURN OLD; END IF;
    IF TG_OP='INSERT' AND EXISTS (
      SELECT 1 FROM content.knowledge_notebook n WHERE n.route=NEW.route AND n.notebook_id=NEW.notebook_id AND NOT n.account_erased
    ) THEN RETURN NEW; END IF;
  ELSE
    IF TG_OP='INSERT' THEN
      PERFORM 1 FROM content.knowledge_document d JOIN content.knowledge_notebook n
        ON n.route=d.route AND n.notebook_id=d.notebook_id
      WHERE d.route=NEW.route AND d.document_id=NEW.document_id AND NOT d.account_erased AND NOT n.account_erased
      FOR SHARE OF n,d;
      IF FOUND THEN RETURN NEW; END IF;
    ELSE
      SELECT * INTO source FROM content.knowledge_document d
      WHERE d.route=OLD.route AND d.document_id=OLD.document_id FOR UPDATE;
      IF source.account_erased AND NOT source.legal_hold THEN
        IF TG_TABLE_NAME='knowledge_revision' AND TG_OP='UPDATE' THEN
          IF NEW.author_account_id IS NULL
            AND NOT NEW.private_basis_known
            AND NEW.private_basis_document_id IS NULL AND NEW.private_basis_revision_id IS NULL
            AND (NEW.copy_provenance IS NULL OR NEW.copy_provenance=OLD.copy_provenance AND NEW.copy_provenance->>'representation'='public')
            AND ROW(NEW.route, NEW.document_id, NEW.revision_id, NEW.title, NEW.language, NEW.canonical_bytes,
                    NEW.body_sha256, NEW.licence, NEW.subject_ids, NEW.recorded_transaction_id, NEW.created_at,
                    NEW.reference_manifest, NEW.media_ids) IS NOT DISTINCT FROM
                ROW(OLD.route, OLD.document_id, OLD.revision_id, OLD.title, OLD.language, OLD.canonical_bytes,
                    OLD.body_sha256, OLD.licence, OLD.subject_ids, OLD.recorded_transaction_id, OLD.created_at,
                    OLD.reference_manifest, OLD.media_ids)
          THEN RETURN NEW; END IF;
        END IF;
        IF TG_OP='DELETE' AND NOT EXISTS (
          SELECT 1 FROM content.knowledge_publication_selection s
          WHERE s.route=source.route AND s.document_id=source.document_id
            AND s.lifecycle_generation=source.retained_public_generation
            AND s.lifecycle_generation=source.lifecycle_generation
            AND s.revision_id=OLD.revision_id
            AND (TG_TABLE_NAME='knowledge_revision' OR s.publication_id=(to_jsonb(OLD)->>'publication_id')::uuid)
        ) THEN RETURN OLD; END IF;
      END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Knowledge revisions and publications are immutable' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION content.guard_knowledge_structure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    PERFORM 1 FROM content.knowledge_notebook n
    WHERE n.route=NEW.route AND n.notebook_id=NEW.notebook_id AND NOT n.account_erased FOR SHARE;
    IF FOUND THEN RETURN NEW; END IF;
  ELSIF EXISTS (
    SELECT 1 FROM content.knowledge_notebook n WHERE n.route=OLD.route AND n.notebook_id=OLD.notebook_id AND n.account_erased
  ) THEN
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    IF TG_TABLE_NAME='knowledge_structure_page' THEN
      IF NEW.left_page_id IS NULL AND NEW.right_page_id IS NULL
        AND (to_jsonb(NEW)-'left_page_id'-'right_page_id') IS NOT DISTINCT FROM
            (to_jsonb(OLD)-'left_page_id'-'right_page_id') THEN RETURN NEW; END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Knowledge structure revisions are immutable' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION content.guard_manuscript() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Manuscript identity survives erasure' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.visibility<>'draft' OR NEW.availability<>'available' OR NEW.author_erased
       OR NEW.published_revision_id IS NOT NULL OR NEW.copy_source_revision_id IS NOT NULL THEN
      RAISE EXCEPTION 'A manuscript starts as a private draft' USING ERRCODE='23514';
    END IF;
    IF NEW.catalogue_id<>NEW.document_id THEN
      PERFORM FROM content.manuscript m
       WHERE m.route=NEW.route AND m.catalogue_id=NEW.catalogue_id AND m.document_id=NEW.catalogue_id
         AND m.author_account_id=NEW.author_account_id AND m.availability='available'
         AND NOT m.author_erased AND m.visibility<>'taken_down' FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Chapter requires its own live opening' USING ERRCODE='23514';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(NEW.route,NEW.catalogue_id,NEW.document_id,NEW.author_account_id,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.route,OLD.catalogue_id,OLD.document_id,OLD.author_account_id,OLD.created_at)
     OR NEW.copy_source_revision_id IS DISTINCT FROM OLD.copy_source_revision_id
     OR NEW.security_revision<OLD.security_revision
     OR (NEW.security_revision=OLD.security_revision AND
         ROW(NEW.head_revision_id,NEW.visibility,NEW.availability,NEW.author_erased)
         IS DISTINCT FROM ROW(OLD.head_revision_id,OLD.visibility,OLD.availability,OLD.author_erased)) THEN
    RAISE EXCEPTION 'Manuscript identity is fixed and changes require a new security revision' USING ERRCODE='23514';
  END IF;
  IF (OLD.author_erased AND NEW.availability<>'erased')
     OR (OLD.author_erased AND NOT NEW.author_erased)
     OR ((OLD.availability='erased' OR OLD.author_erased)
         AND ROW(NEW.head_revision_id,NEW.visibility) IS DISTINCT FROM ROW(OLD.head_revision_id,OLD.visibility)) THEN
    RAISE EXCEPTION 'Manuscript erasure is irreversible' USING ERRCODE='23514';
  END IF;
  IF NEW.head_revision_id<>OLD.head_revision_id AND
     (NEW.availability<>'available' OR NEW.author_erased OR 'taken_down' IN (OLD.visibility,NEW.visibility)) THEN
    RAISE EXCEPTION 'An unavailable manuscript cannot change head' USING ERRCODE='23514';
  END IF;

  -- Each head change advances security_revision. A retained validator cannot become
  -- current again, even if a visibility round trip preserved every byte.
  IF NEW.head_revision_id<>OLD.head_revision_id AND NOT EXISTS (
    SELECT FROM content.manuscript_revision r
     WHERE r.route=OLD.route AND r.catalogue_id=OLD.catalogue_id AND r.document_id=OLD.document_id
       AND r.revision_id=NEW.head_revision_id AND r.base_security_revision=OLD.security_revision
       AND r.availability='available'
  ) THEN
    RAISE EXCEPTION 'Manuscript head requires a fresh revision' USING ERRCODE='23514';
  END IF;

  -- Moderation keeps the author's public selection across a takedown. Only
  -- an explicit decision can replace it, with a fresh copy of the observed head.
  IF NEW.published_revision_id IS DISTINCT FROM OLD.published_revision_id THEN
    IF 'taken_down' IN (OLD.visibility,NEW.visibility)
       OR NEW.head_revision_id=OLD.head_revision_id
       OR (NEW.visibility='published' AND NEW.published_revision_id<>NEW.head_revision_id)
       OR NOT EXISTS (
         SELECT FROM content.manuscript_revision a JOIN content.manuscript_revision b
           USING (route,catalogue_id,document_id)
          WHERE a.route=OLD.route AND a.catalogue_id=OLD.catalogue_id AND a.document_id=OLD.document_id
            AND a.revision_id=OLD.head_revision_id AND b.revision_id=NEW.head_revision_id
            AND a.availability='available' AND b.availability='available'
            AND ROW(a.title,a.body_sha256,a.licence,a.subject_ids,a.media_ids)
                = ROW(b.title,b.body_sha256,b.licence,b.subject_ids,b.media_ids)
       ) THEN
      RAISE EXCEPTION 'Opening publication requires a fresh copy of the reviewed draft' USING ERRCODE='23514';
    END IF;
  END IF;
  IF NEW.head_revision_id<>OLD.head_revision_id AND NEW.document_id=NEW.catalogue_id THEN
    NEW.copy_source_revision_id := NULL;
    IF NEW.published_revision_id IS DISTINCT FROM NEW.head_revision_id THEN
      -- Keep the source of an unchanged draft across repeated saves and
      -- withdrawal. Returning to the public text is a discard, even when
      -- the intervening edit changed only the title or Subject references.
      SELECT a.revision_id INTO NEW.copy_source_revision_id
        FROM content.manuscript_revision a JOIN content.manuscript_revision b
          USING (route,catalogue_id,document_id)
       WHERE a.route=OLD.route AND a.catalogue_id=OLD.catalogue_id AND a.document_id=OLD.document_id
         AND a.revision_id IN (OLD.published_revision_id,OLD.copy_source_revision_id,OLD.head_revision_id)
         AND b.revision_id=NEW.head_revision_id
         AND ROW(a.title,a.body_sha256,a.licence,a.subject_ids,a.media_ids)
             = ROW(b.title,b.body_sha256,b.licence,b.subject_ids,b.media_ids)
       ORDER BY (a.revision_id IS NOT DISTINCT FROM OLD.published_revision_id) DESC,
                (a.revision_id IS NOT DISTINCT FROM OLD.copy_source_revision_id) DESC
       LIMIT 1;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_manuscript_media() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- media_erasure_guard validates this exact, one-way owner de-identification.
  IF TG_OP='UPDATE' AND OLD.uploader_id IS NOT NULL AND NEW.uploader_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.purpose = 'manuscript-image' AND OLD.claimed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Manuscript claims are permanent' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF (OLD.purpose = 'manuscript-image' OR NEW.purpose = 'manuscript-image') AND (
    ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.purpose)
      IS DISTINCT FROM ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.purpose)
    OR (OLD.claimed_at IS NOT NULL AND ROW(NEW.claimed_at, NEW.claimed_document_id)
      IS DISTINCT FROM ROW(OLD.claimed_at, OLD.claimed_document_id))
  ) THEN
    RAISE EXCEPTION 'Manuscript media cannot be reassigned' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_manuscript_restriction() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.lifted_at IS NULL AND NEW.lifted_at IS NOT NULL
     AND (to_jsonb(NEW)-'lifted_at')=(to_jsonb(OLD)-'lifted_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Manuscript restrictions may only be lifted' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION content.guard_manuscript_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' AND NEW.availability='available' THEN
    SELECT d.security_revision INTO NEW.base_security_revision
      FROM content.manuscript d JOIN content.manuscript o USING (route,catalogue_id)
     WHERE d.route=NEW.route AND d.catalogue_id=NEW.catalogue_id AND d.document_id=NEW.document_id
       AND o.document_id=NEW.catalogue_id AND d.availability='available' AND o.availability='available'
       AND NOT d.author_erased AND NOT o.author_erased AND 'taken_down' NOT IN (d.visibility,o.visibility)
     FOR SHARE OF d,o;
    IF FOUND THEN RETURN NEW; END IF;
  ELSIF TG_OP='UPDATE' AND OLD.availability='available' AND NEW.availability='erased'
    AND ROW(OLD.route,OLD.catalogue_id,OLD.document_id,OLD.revision_id,OLD.base_security_revision,
            OLD.recorded_transaction_id,OLD.recorded_at)
      IS NOT DISTINCT FROM
        ROW(NEW.route,NEW.catalogue_id,NEW.document_id,NEW.revision_id,NEW.base_security_revision,
            NEW.recorded_transaction_id,NEW.recorded_at)
    AND EXISTS (SELECT FROM content.manuscript d
                 WHERE d.route=OLD.route AND d.catalogue_id=OLD.catalogue_id AND d.document_id=OLD.document_id
                   AND d.author_erased AND d.availability='erased') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A manuscript revision is immutable until explicit erasure' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION content.guard_media_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.uploader_id IS NULL OR NEW.reservation_request_id IS NULL THEN
      RAISE EXCEPTION 'Media requires a reservation owner' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND ROW(NEW.uploader_id,NEW.reservation_request_id)
     IS DISTINCT FROM ROW(OLD.uploader_id,OLD.reservation_request_id) THEN
    IF OLD.uploader_id IS NOT NULL AND NEW.uploader_id IS NULL AND NEW.reservation_request_id IS NULL
       AND NEW.container_id=(CASE WHEN OLD.purpose='avatar' THEN OLD.media_id ELSE OLD.container_id END)
       AND (to_jsonb(NEW)-ARRAY['uploader_id','reservation_request_id','container_id'])
          =(to_jsonb(OLD)-ARRAY['uploader_id','reservation_request_id','container_id'])
       AND ((OLD.erased AND NOT OLD.trashed AND to_jsonb(OLD)->>'storage_purged'='true')
         OR (NOT OLD.erased AND OLD.claimed_at IS NOT NULL AND OLD.purpose<>'avatar'
           AND (OLD.purpose<>'cover' OR to_jsonb(OLD)->>'wiki_credit_erased'='true')))
       AND EXISTS (SELECT FROM access.erasure e JOIN access.account a USING(route,account_id)
         WHERE e.route=get_byte(uuid_send(OLD.uploader_id),10)*256+get_byte(uuid_send(OLD.uploader_id),11)
           AND e.account_id=OLD.uploader_id AND a.state='deleted' AND a.authn_fenced AND e.version=1) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Media reservation ownership is immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.erased THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Erased media identity must survive cleanup' USING ERRCODE = '23514';
    END IF;
    IF (NOT OLD.trashed AND (NOT NEW.erased OR NEW.trashed)) OR
       ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.key,
           NEW.sha256, NEW.actual_byte_count, NEW.state, NEW.decision)
       IS DISTINCT FROM
       ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.key,
           OLD.sha256, OLD.actual_byte_count, OLD.state, OLD.decision) THEN
      RAISE EXCEPTION 'Media erasure and exact identity are irreversible' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW.erased IS DISTINCT FROM OLD.erased AND NEW.security_revision <= OLD.security_revision THEN
    RAISE EXCEPTION 'Media erasure requires an increasing security revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_media_security() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.security_revision < OLD.security_revision
     OR (NEW.taken_down IS DISTINCT FROM OLD.taken_down
         AND NEW.security_revision <= OLD.security_revision) THEN
    RAISE EXCEPTION 'Media takedown changes require an increasing security revision'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_operation_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Operation identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF num_nonnulls(NEW.native_workflow_id, NEW.source_epoch, NEW.source_partition,
        NEW.source_position, NEW.source_event_index) <> 0 THEN
      RAISE EXCEPTION 'Operation source is bound only after recording' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index'])
        IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index']) THEN
      IF (to_jsonb(NEW) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index',
          'initiator_account_id','author_account_id','actor_account_id','original_operator_account_id','actor_client_id','actor_requested_by'])
          IS DISTINCT FROM
          (to_jsonb(OLD) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index',
          'initiator_account_id','author_account_id','actor_account_id','original_operator_account_id','actor_client_id','actor_requested_by'])
        OR (NEW.initiator_account_id IS NOT NULL AND NEW.initiator_account_id IS DISTINCT FROM OLD.initiator_account_id)
        OR (NEW.author_account_id IS NOT NULL AND NEW.author_account_id IS DISTINCT FROM OLD.author_account_id)
        OR (NEW.actor_account_id IS NOT NULL AND NEW.actor_account_id IS DISTINCT FROM OLD.actor_account_id)
        OR (NEW.original_operator_account_id IS NOT NULL AND NEW.original_operator_account_id IS DISTINCT FROM OLD.original_operator_account_id)
        OR (NEW.actor_client_id IS NOT NULL AND NEW.actor_client_id IS DISTINCT FROM OLD.actor_client_id)
        OR (NEW.actor_requested_by IS NOT NULL AND NEW.actor_requested_by IS DISTINCT FROM OLD.actor_requested_by)
        OR OLD.native_workflow_id IS NULL
        OR NOT EXISTS (SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=OLD.native_workflow_id
          AND status IN ('SUCCESS','ERROR','CANCELLED','MAX_RECOVERY_ATTEMPTS_EXCEEDED')) THEN
        RAISE EXCEPTION 'Operation identity and source binding are immutable' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF OLD.native_workflow_id IS NOT NULL AND ROW(NEW.native_workflow_id, NEW.source_epoch,
        NEW.source_partition, NEW.source_position, NEW.source_event_index) IS DISTINCT FROM
        ROW(OLD.native_workflow_id, OLD.source_epoch, OLD.source_partition, OLD.source_position, OLD.source_event_index) THEN
      RAISE EXCEPTION 'Operation identity and source binding are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_post_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.author_erased AND NOT NEW.author_erased THEN
    RAISE EXCEPTION 'Author erasure is irreversible' USING ERRCODE = '23514';
  END IF;
  IF OLD.availability = 'erased' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Erased post identity must survive cleanup' USING ERRCODE = '23514';
    END IF;
    IF NEW.head_revision_id IS DISTINCT FROM OLD.head_revision_id
       OR (NEW.availability = 'erased' AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
       OR (NEW.availability <> 'erased' AND
           (OLD.deleted_at IS NULL OR OLD.purge_started_at IS NOT NULL OR OLD.purge_completed)) THEN
      RAISE EXCEPTION 'Purged post erasure is irreversible' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF OLD.purge_started_at IS NOT NULL AND NEW.purge_started_at IS DISTINCT FROM OLD.purge_started_at
     OR OLD.purge_completed AND NOT NEW.purge_completed THEN
    RAISE EXCEPTION 'Post purge is irreversible' USING ERRCODE = '23514';
  END IF;
  IF NEW.availability IS DISTINCT FROM OLD.availability
     AND NEW.security_revision <= OLD.security_revision THEN
    RAISE EXCEPTION 'Post availability requires an increasing security revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_protected_work_placement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A protected placement retains its withdrawal' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.withdrawn THEN
      RAISE EXCEPTION 'A protected placement must start published' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.withdrawn OR NOT NEW.withdrawn OR
    (to_jsonb(NEW) - 'withdrawn') IS DISTINCT FROM (to_jsonb(OLD) - 'withdrawn')
  THEN
    RAISE EXCEPTION 'A protected placement may only be withdrawn' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_protected_work_release_source_consent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.consent_revision <> 1 OR NEW.state <> 'issued' THEN
      RAISE EXCEPTION 'Invalid initial protected source consent' USING ERRCODE = '23514';
    END IF;
  ELSIF (to_jsonb(NEW) - 'state' - 'consent_revision') IS DISTINCT FROM
        (to_jsonb(OLD) - 'state' - 'consent_revision')
        OR NEW.state = OLD.state OR NEW.consent_revision <> OLD.consent_revision + 1 THEN
    RAISE EXCEPTION 'Protected source consent requires an exact next lifecycle revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_reaction_count() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route, NEW.target_id, NEW.source_partition, NEW.kind)
       IS DISTINCT FROM ROW(OLD.route, OLD.target_id, OLD.source_partition, OLD.kind)
     OR ROW(NEW.source_epoch, NEW.source_position) < ROW(OLD.source_epoch, OLD.source_position) THEN
    RAISE EXCEPTION 'Reaction count identity and source watermark cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_reaction_total() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route, NEW.target_id, NEW.kind)
       IS DISTINCT FROM ROW(OLD.route, OLD.target_id, OLD.kind)
     OR ROW(NEW.source_epoch, NEW.source_position) < ROW(OLD.source_epoch, OLD.source_position) THEN
    RAISE EXCEPTION 'Reaction total identity and source watermark cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_realm_media_claim() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- media_erasure_guard validates this exact, one-way owner de-identification.
  IF TG_OP='UPDATE' AND OLD.uploader_id IS NOT NULL AND NEW.uploader_id IS NULL THEN RETURN NEW; END IF;
  IF OLD.purpose IN ('knowledge-image','blog-image') AND OLD.claimed_at IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Document media claims are permanent' USING ERRCODE = '23514';
    END IF;
    IF ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.purpose, NEW.claimed_at)
      IS DISTINCT FROM
      ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.purpose, OLD.claimed_at) THEN
      RAISE EXCEPTION 'Document media claims are permanent' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF OLD.claimed_realm_id IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Realm media claims are permanent' USING ERRCODE = '23514';
    END IF;
    IF ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.purpose, NEW.claimed_at, NEW.claimed_realm_id)
      IS DISTINCT FROM
      ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.purpose, OLD.claimed_at, OLD.claimed_realm_id) THEN
      RAISE EXCEPTION 'Realm media claims are permanent' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_report() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.outcome IS NULL AND NEW.outcome IS NOT NULL
     AND (to_jsonb(NEW) - ARRAY['outcome', 'resolved_at', 'resolved_by', 'decision_id'])
       = (to_jsonb(OLD) - ARRAY['outcome', 'resolved_at', 'resolved_by', 'decision_id']) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NOT OLD.resolver_erased AND OLD.resolved_by IS NOT NULL
     AND OLD.outcome IS NOT NULL AND NEW.resolver_erased AND NEW.resolved_by IS NULL
     AND (to_jsonb(NEW) - ARRAY['resolved_by', 'resolver_erased'])
       = (to_jsonb(OLD) - ARRAY['resolved_by', 'resolver_erased'])
     AND EXISTS (SELECT FROM access.erasure e JOIN access.account a USING (route,account_id)
                 WHERE e.route=(get_byte(uuid_send(OLD.resolved_by),10)*256+get_byte(uuid_send(OLD.resolved_by),11))
                   AND e.account_id=OLD.resolved_by AND e.version=1 AND a.state='deleted' AND a.authn_fenced) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NOT OLD.reporter_erased AND OLD.reporter_account_id IS NOT NULL
     AND NEW.reporter_erased AND NEW.reporter_account_id IS NULL AND NEW.evidence IS NULL
     AND NEW.rule_post_id IS NULL AND NEW.rule_revision_id IS NULL AND NEW.rule_block_id IS NULL
     AND (to_jsonb(NEW) - ARRAY['evidence', 'reporter_account_id', 'reporter_erased', 'rule_post_id', 'rule_revision_id', 'rule_block_id'])
       = (to_jsonb(OLD) - ARRAY['evidence', 'reporter_account_id', 'reporter_erased', 'rule_post_id', 'rule_revision_id', 'rule_block_id']) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Report records and their resolved outcomes are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE FUNCTION content.guard_review_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  thread_kind text;
  first_post_id uuid;
  review_subject_id uuid;
BEGIN
  SELECT t.kind, t.first_post_id, t.review_subject_id
    INTO thread_kind, first_post_id, review_subject_id
  FROM content.thread t
  WHERE t.route = NEW.route AND t.thread_id = NEW.thread_id;

  IF thread_kind IS NULL THEN
    RAISE EXCEPTION 'Revision thread is missing' USING ERRCODE = '23503';
  END IF;
  IF (thread_kind <> 'review' OR NEW.post_id <> first_post_id)
     AND (cardinality(NEW.review_tag_ids) > 0 OR cardinality(NEW.platform_review_tag_ids) > 0) THEN
    RAISE EXCEPTION 'Only a review opening can carry review tags' USING ERRCODE = '23514';
  END IF;
  IF thread_kind = 'review' THEN
    IF NEW.post_id = first_post_id AND NEW.subject_ids IS DISTINCT FROM ARRAY[review_subject_id]::uuid[] THEN
      RAISE EXCEPTION 'A review revision must retain exactly its target subject' USING ERRCODE = '23514';
    END IF;
    IF NEW.post_id <> first_post_id AND NEW.vote_citation IS NOT NULL THEN
      RAISE EXCEPTION 'Only a review first post may cite a vote' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.vote_citation IS NOT NULL THEN
    RAISE EXCEPTION 'Only a review may cite a vote' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_review_thread() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NOT OLD.review_live AND NEW.review_live AND NOT EXISTS (
    SELECT 1 FROM content.post p WHERE p.route = NEW.route AND p.post_id = NEW.first_post_id
      AND p.availability = 'available' AND p.purge_started_at IS NULL
      AND p.visibility <> 'taken_down' AND NEW.availability = 'available' AND NEW.visibility <> 'taken_down'
  ) THEN
    RAISE EXCEPTION 'A removed review cannot become live again' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Revision identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.thread_id, NEW.post_id, NEW.revision_id,
         NEW.licence, NEW.subject_ids, NEW.board_id, NEW.recorded_transaction_id, NEW.recorded_at,
         NEW.media_ids, NEW.vote_citation, NEW.review_tag_ids, NEW.platform_review_tag_ids)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.thread_id, OLD.post_id, OLD.revision_id,
         OLD.licence, OLD.subject_ids, OLD.board_id, OLD.recorded_transaction_id, OLD.recorded_at,
         OLD.media_ids, OLD.vote_citation, OLD.review_tag_ids, OLD.platform_review_tag_ids)
     OR OLD.availability <> 'available' OR NEW.availability <> 'erased'
     OR OLD.body IS NULL OR OLD.body_sha256 IS NULL
     OR NEW.body IS NOT NULL OR NEW.body_sha256 IS NOT NULL OR NEW.search_text IS NOT NULL
     OR NOT EXISTS (
       SELECT 1 FROM content.post p
       WHERE p.route = OLD.route AND p.thread_id = OLD.thread_id AND p.post_id = OLD.post_id
         AND ((p.availability = 'erased' AND p.purge_started_at IS NOT NULL) OR
           (p.author_erased AND p.availability = 'available' AND p.visibility = 'published'
            AND p.head_revision_id <> OLD.revision_id))
     ) THEN
    RAISE EXCEPTION 'Revisions are immutable except explicit erasure' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_revision_disclosure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Revision disclosure identity is retained for source erasure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.disclosure_id, NEW.operation_id, NEW.thread_id, NEW.post_id, NEW.revision_id,
         NEW.body_sha256, NEW.licence, NEW.catalogue_id, NEW.catalogue_route,
         NEW.source_post_transaction_id, NEW.source_thread_transaction_id,
         NEW.source_post_security_revision, NEW.source_thread_security_revision,
         NEW.issuer_account_id, NEW.issued_transaction_id, NEW.issued_at,
         NEW.audience_kind, NEW.policy_version, NEW.actor_client_id, NEW.actor_scopes,
         NEW.actor_requested_by, NEW.actor_authn_epoch, NEW.original_minimum_authn_epoch,
         NEW.original_operator_account_id, NEW.original_delegation_transaction_id,
         NEW.original_delegation_issued_valid, NEW.source_digest,
         NEW.creation_idempotency_key, NEW.creation_request_digest)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.disclosure_id, OLD.operation_id, OLD.thread_id, OLD.post_id, OLD.revision_id,
         OLD.body_sha256, OLD.licence, OLD.catalogue_id, OLD.catalogue_route,
         OLD.source_post_transaction_id, OLD.source_thread_transaction_id,
         OLD.source_post_security_revision, OLD.source_thread_security_revision,
         OLD.issuer_account_id, OLD.issued_transaction_id, OLD.issued_at,
         OLD.audience_kind, OLD.policy_version, OLD.actor_client_id, OLD.actor_scopes,
         OLD.actor_requested_by, OLD.actor_authn_epoch, OLD.original_minimum_authn_epoch,
         OLD.original_operator_account_id, OLD.original_delegation_transaction_id,
         OLD.original_delegation_issued_valid, OLD.source_digest,
         OLD.creation_idempotency_key, OLD.creation_request_digest)
     OR OLD.revoked_at IS NOT NULL
     OR NEW.revoked_at IS NULL THEN
    RAISE EXCEPTION 'Revision disclosure binding is immutable and revocation is terminal' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_source_fence() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Source fence identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF (NEW.taken_down_at IS NULL) <> (NEW.takedown_id IS NULL)
    OR (NOT NEW.taken_down AND NEW.taken_down_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Source fence takedown time and id must be set together on takedown'
      USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.route, NEW.source, NEW.external_id, NEW.field_group)
        IS DISTINCT FROM ROW(OLD.route, OLD.source, OLD.external_id, OLD.field_group)
      OR NEW.security_revision < OLD.security_revision
      OR (NEW.taken_down IS DISTINCT FROM OLD.taken_down AND NEW.security_revision <= OLD.security_revision) THEN
      RAISE EXCEPTION 'Source fence identity is immutable and takedown requires an increasing security revision'
        USING ERRCODE = '23514';
    END IF;
    IF (OLD.taken_down AND NEW.taken_down)
        AND ROW(NEW.taken_down_at, NEW.takedown_id)
          IS DISTINCT FROM ROW(OLD.taken_down_at, OLD.takedown_id)
      OR (NOT OLD.taken_down AND NEW.taken_down AND NEW.taken_down_at IS NULL) THEN
      RAISE EXCEPTION 'Source fence takedown provenance is immutable and required on transition'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.guard_subject_thread() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route, NEW.subject_id, NEW.thread_route, NEW.thread_id)
       IS DISTINCT FROM ROW(OLD.route, OLD.subject_id, OLD.thread_route, OLD.thread_id)
     OR ROW(NEW.source_epoch, NEW.source_position) <= ROW(OLD.source_epoch, OLD.source_position)
     OR NEW.last_activity_at < OLD.last_activity_at THEN
    RAISE EXCEPTION 'Subject thread identity, activity and source watermark cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.hosted_language_cleanup_allowed(p_route integer, p_catalogue uuid, p_stage uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM content.hosted_publication_staging_cleanup c
    JOIN content.hosted_publication_staging s USING (route,catalogue_id,stage_id)
    WHERE c.route=p_route AND c.catalogue_id=p_catalogue AND c.stage_id=p_stage
      AND c.cleanup_active AND c.completed_at IS NULL
      AND s.status=c.terminal_status AND s.owner_epoch=c.owner_epoch AND s.sealed_at IS NULL
      AND current_setting('content.hosted_publication_staging_cleanup',true)=
          format('%s:%s:%s:%s',c.route,c.catalogue_id,c.stage_id,c.owner_epoch)
  ) OR EXISTS (
    SELECT 1 FROM content.hosted_version_candidate_cleanup c
    JOIN content.hosted_publication_staging s USING (route,catalogue_id,stage_id)
    WHERE c.route=p_route AND c.catalogue_id=p_catalogue AND c.stage_id=p_stage
      AND c.phase='generation' AND c.cleanup_active AND c.completed_at IS NULL
      AND s.status=c.terminal_status AND s.owner_epoch=c.owner_epoch AND s.sealed_at IS NOT NULL
      AND current_setting('content.hosted_version_candidate_cleanup',true)=
          format('%s:%s:%s:%s',c.route,c.catalogue_id,c.stage_id,c.generation_id)
  );
$$;

CREATE FUNCTION content.hosted_occurrence_subtree_height(encoded jsonb) RETURNS smallint
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT (
    SELECT (field.value->1->>'value')::smallint
    FROM jsonb_array_elements(
      CASE WHEN encoded->>'kind'='object' THEN encoded->'value' ELSE '[]'::jsonb END
    ) AS field(value)
    WHERE field.value->>0 = 'subtreeHeight'
    LIMIT 1
  )
$$;

CREATE FUNCTION content.index_hosted_post_subject() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO content.hosted_post_subject (route, subject_id, thread_id)
  SELECT NEW.route, ref.subject_id, NEW.thread_id
  FROM content.post p
  JOIN content.revision r
    ON (r.route,r.thread_id,r.post_id,r.revision_id) = (p.route,p.thread_id,p.post_id,p.head_revision_id)
  CROSS JOIN LATERAL unnest(r.subject_ids) ref(subject_id)
  WHERE (p.route,p.thread_id,p.post_id) = (NEW.route,NEW.thread_id,NEW.catalogue_id)
    AND NEW.route = get_byte(uuid_send(ref.subject_id), 10) * 256 + get_byte(uuid_send(ref.subject_id), 11)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.knowledge_block_ids(bytes bytea) RETURNS text[]
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  WITH RECURSIVE nodes(value) AS (
    SELECT convert_from(bytes, 'UTF8')::jsonb -> 'doc'
    UNION ALL
    SELECT child.value
    FROM nodes
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(nodes.value -> 'content', '[]'::jsonb)) child(value)
  )
  SELECT COALESCE(array_agg(value -> 'attrs' ->> 'id')
    FILTER (WHERE value -> 'attrs' ->> 'id' IS NOT NULL), '{}'::text[])
  FROM nodes;
$$;

CREATE FUNCTION content.knowledge_document_eligible(selected_route integer, selected_document uuid, include_trashed_target boolean DEFAULT false) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  WITH RECURSIVE retained AS (
    SELECT 1 FROM content.knowledge_document d
    JOIN content.knowledge_publication p
      ON p.route=d.route AND p.document_id=d.document_id AND p.publication_id=d.current_publication_id
     AND p.lifecycle_generation=d.lifecycle_generation
    JOIN content.knowledge_publication_selection s
      ON s.route=p.route AND s.document_id=p.document_id AND s.lifecycle_generation=p.lifecycle_generation
     AND s.revision_id=p.revision_id AND s.publication_id=p.publication_id
    WHERE d.route=selected_route AND d.document_id=selected_document AND d.account_erased
      AND d.retained_public_generation=d.lifecycle_generation AND d.deleted_at IS NULL
      AND d.purge_started_at IS NULL AND NOT d.purge_completed
  ), path AS (
    SELECT p.notebook_id,p.placement_id,p.parent_id,0 AS depth,
      (d.deleted_at IS NULL OR include_trashed_target) AND d.purge_started_at IS NULL AND NOT d.purge_completed AS eligible
    FROM content.knowledge_document d
    JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id AND NOT n.account_erased
    JOIN content.knowledge_placement p ON p.route=d.route AND p.notebook_id=d.notebook_id AND p.document_id=d.document_id
    WHERE d.route=selected_route AND d.document_id=selected_document AND NOT d.account_erased
    UNION ALL
    SELECT p.notebook_id,p.placement_id,p.parent_id,child.depth+1,
      d.deleted_at IS NULL AND d.purge_started_at IS NULL AND NOT d.purge_completed
    FROM path child
    JOIN content.knowledge_placement p
      ON p.route=selected_route AND p.notebook_id=child.notebook_id AND p.placement_id=child.parent_id
    JOIN content.knowledge_document d ON d.route=p.route AND d.notebook_id=p.notebook_id AND d.document_id=p.document_id
    WHERE child.depth<31
  )
  SELECT EXISTS(SELECT 1 FROM retained) OR COALESCE(bool_and(eligible) AND bool_or(parent_id IS NULL),false) FROM path;
$$;

CREATE FUNCTION content.lock_hosted_language_opening(p_route integer, p_catalogue uuid, terminal boolean) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE source_thread uuid;
BEGIN
  SELECT thread_id INTO source_thread FROM content.hosted_catalogue
    WHERE route=p_route AND catalogue_id=p_catalogue;
  IF NOT FOUND THEN RETURN false; END IF;
  IF source_thread IS NULL THEN
    PERFORM 1 FROM content.manuscript m
      WHERE m.route=p_route AND m.catalogue_id=p_catalogue AND m.document_id=p_catalogue
        AND CASE WHEN terminal THEN m.author_erased AND m.availability='erased'
                 ELSE m.availability='available' AND NOT m.author_erased AND m.visibility<>'taken_down' END
      FOR UPDATE;
  ELSE
    PERFORM 1 FROM content.post p
      WHERE p.route=p_route AND p.thread_id=source_thread AND p.post_id=p_catalogue
        AND CASE WHEN terminal THEN (p.availability='erased' AND p.purge_started_at IS NOT NULL)
                                 OR (p.availability='available' AND p.visibility='published' AND p.author_erased)
                 ELSE p.availability='available' AND NOT p.author_erased END
      FOR UPDATE;
  END IF;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION content.mark_hosted_locator_pending() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE content.post SET hosted_locator_pending=true
    WHERE route=NEW.route AND thread_id=NEW.thread_id AND post_id=NEW.catalogue_id;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.mark_restored_hosted_locator_pending() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.availability='available' AND OLD.availability IS DISTINCT FROM NEW.availability
    AND EXISTS (SELECT 1 FROM content.hosted_catalogue
      WHERE route=NEW.route AND thread_id=NEW.thread_id AND catalogue_id=NEW.post_id) THEN
    NEW.hosted_locator_pending=true;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.media_routes_match(route integer, media_ids uuid[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  SELECT COALESCE(bool_and(media_id IS NOT NULL AND
    route = get_byte(uuid_send(media_id), 10) * 256 + get_byte(uuid_send(media_id), 11)), true)
  FROM unnest(media_ids) AS media_id
$$;

CREATE FUNCTION content.operation_routable_uuid(id uuid) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT id::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
$_$;

CREATE FUNCTION content.operation_scopes_valid(scopes text[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT (cardinality(scopes) = 0 OR array_ndims(scopes) = 1)
    AND cardinality(scopes) <= 512
    AND octet_length(array_to_string(scopes, ' ')) <= 66047
    AND COALESCE(bool_and(scope IS NOT NULL AND scope ~ '^[!-~]{1,128}$'
      AND position('"' in scope) = 0 AND position(chr(92) in scope) = 0), true)
  FROM unnest(scopes) AS scope
$_$;

CREATE FUNCTION content.record_review_discovery_dependencies() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.kind = 'review' THEN
    INSERT INTO content.review_discovery_dependency(route,thread_id,gate_kind,gate_key)
    SELECT NEW.route, NEW.thread_id, keys.kind, keys.id
    FROM (SELECT NULLIF(NEW.publication_place_id, '00000000-0000-8000-8000-000000000000') AS realm_id) place
    LEFT JOIN community.realm r ON r.route = get_byte(uuid_send(place.realm_id),10)*256
                                               + get_byte(uuid_send(place.realm_id),11)
      AND r.realm_id = place.realm_id
    CROSS JOIN LATERAL (VALUES ('thread',NEW.thread_id),('post',NEW.first_post_id),
      ('subject',NEW.review_subject_id),('account',NEW.author_account_id),
      ('realm',place.realm_id),('context',r.context_id),
      ('context','00000000-0000-8000-8000-000000000000'::uuid)) AS keys(kind,id)
    WHERE keys.id IS NOT NULL
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- A review lives at its author's route. Keep only its live opening's question keys
-- here. Audience, moderation and citation disclosure still belong to the readers.
CREATE FUNCTION content.refresh_review_question_locator() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  opening uuid;
  target uuid;
  live boolean;
BEGIN
  SELECT first_post_id, review_subject_id, review_live INTO opening, target, live
  FROM content.thread
  WHERE route=NEW.route AND thread_id=NEW.thread_id AND kind='review';
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME='post' THEN
    IF NEW.post_id IS DISTINCT FROM opening THEN RETURN NULL; END IF;
  END IF;

  DELETE FROM content.review_question_locator
  WHERE route=NEW.route AND thread_id=NEW.thread_id;
  IF live THEN
    INSERT INTO content.review_question_locator(route, thread_id, subject_id, question_id, revision_id)
    SELECT p.route, p.thread_id, target, (citation->>'questionId')::uuid, r.revision_id
    FROM content.post p
    JOIN content.revision r ON (r.route,r.thread_id,r.post_id,r.revision_id) =
                               (p.route,p.thread_id,p.post_id,p.head_revision_id)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(r.vote_citation)='object' THEN jsonb_build_array(r.vote_citation)
           ELSE r.vote_citation END
    ) AS entries(citation)
    WHERE p.route=NEW.route AND p.thread_id=NEW.thread_id AND p.post_id=opening;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION content.redact_hosted_ordered_title(payload jsonb, nested boolean) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $$
DECLARE fields jsonb;
BEGIN
  IF payload->>'kind' IS DISTINCT FROM 'object' OR jsonb_typeof(payload->'value') IS DISTINCT FROM 'array' THEN
    RETURN payload;
  END IF;
  SELECT jsonb_agg(
    CASE
      WHEN nested AND pair->>0='value' THEN
        jsonb_build_array('value',content.redact_hosted_ordered_title(pair->1,false))
      WHEN NOT nested AND pair->>0='title' AND pair->1->>'kind'='primitive'
           AND jsonb_typeof(pair->1->'value')='string' THEN
        jsonb_build_array('title',jsonb_build_object('kind','primitive','value',NULL))
      ELSE pair
    END ORDER BY ordinal
  ) INTO fields
  FROM jsonb_array_elements(payload->'value') WITH ORDINALITY entry(pair,ordinal);
  RETURN jsonb_set(payload,'{value}',COALESCE(fields,'[]'::jsonb));
END;
$$;

CREATE FUNCTION content.refresh_community_poll_directory() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  opening_id uuid;
  thread_published boolean;
BEGIN
  -- Select the immutable opening key first. Joining through the thread prefix alone
  -- can scan every reply during an otherwise point-sized moderation decision.
  SELECT t.first_post_id, t.visibility = 'published' AND t.availability = 'available'
    INTO opening_id, thread_published
  FROM content.thread t
  WHERE (t.route, t.thread_id) = (NEW.route, NEW.thread_id);
  IF NOT FOUND THEN RETURN NEW; END IF;

  UPDATE content.community_poll p
  SET directory_published = thread_published AND opening.visibility = 'published'
    AND opening.availability = 'available' AND NOT opening.author_erased
  FROM content.post opening
  WHERE (p.route, p.thread_id) = (NEW.route, NEW.thread_id)
    AND (opening.route, opening.thread_id, opening.post_id) = (NEW.route, NEW.thread_id, opening_id)
    AND p.realm_id IS NOT NULL AND p.question IS NOT NULL
    AND p.directory_published IS DISTINCT FROM
      (thread_published AND opening.visibility = 'published'
        AND opening.availability = 'available' AND NOT opening.author_erased);
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.register_hosted_publication_retention_pending() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO content.hosted_publication_retention_pending(route,catalogue_id,stage_id,available_at)
  VALUES (NEW.route,NEW.catalogue_id,NEW.stage_id,NEW.expires_at)
  ON CONFLICT (route,catalogue_id,stage_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.release_hosted_publication_retention_pending() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- A revision permanently retains its generation, even after the public pointer moves.
  DELETE FROM content.hosted_publication_retention_pending pending
  USING content.hosted_version_release_candidate candidate
  WHERE candidate.route=NEW.route AND candidate.catalogue_id=NEW.catalogue_id
    AND candidate.generation_id=NEW.generation_id
    AND pending.route=candidate.route AND pending.catalogue_id=candidate.catalogue_id
    AND pending.stage_id=candidate.stage_id;
  RETURN NEW;
END;
$$;

CREATE FUNCTION content.register_moderation_directory_reference() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM 1 FROM content.moderation_directory_install WHERE singleton FOR UPDATE;
  IF TG_OP = 'DELETE' THEN
    DELETE FROM content.moderation_directory_reference WHERE route=OLD.route AND board_id=OLD.board_id;
  ELSE
    IF TG_OP = 'UPDATE' AND ROW(OLD.route,OLD.board_id) IS DISTINCT FROM ROW(NEW.route,NEW.board_id) THEN
      DELETE FROM content.moderation_directory_reference WHERE route=OLD.route AND board_id=OLD.board_id;
    END IF;
    INSERT INTO content.moderation_directory_reference(route,board_id,realm_id)
    VALUES(NEW.route,NEW.board_id,NEW.realm_id)
    ON CONFLICT(route,board_id) DO UPDATE SET realm_id=EXCLUDED.realm_id;
  END IF;
  -- Labels stay in their owner. Even a same-key replacement retires frontiers.
  UPDATE content.moderation_directory_install SET generation=generation+1 WHERE singleton;
  RETURN NULL;
END;
$$;

CREATE FUNCTION content.valid_hosted_language_target(catalogue uuid, target jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT
    AS $_$
  SELECT jsonb_typeof(target->'sha256')='string' AND target->>'sha256' ~ '^[0-9a-f]{64}$'
    AND target->>'revisionId' = (target->>'revisionId')::uuid::text
    AND CASE WHEN target ? 'documentId' THEN
      target - 'revisionId' - 'sha256' =
        jsonb_build_object('catalogueId',catalogue,'documentId',(target->>'documentId')::uuid)
      AND content.valid_hosted_stage_target(catalogue,'book/' || catalogue::text,
                                           (target->>'documentId')::uuid,(target->>'revisionId')::uuid)
    ELSE
      target - 'revisionId' - 'sha256' =
        jsonb_build_object('threadId',(target->>'threadId')::uuid,'postId',(target->>'postId')::uuid)
      AND content.valid_hosted_stage_target(catalogue,'thread/' || (target->>'threadId'),
                                           (target->>'postId')::uuid,(target->>'revisionId')::uuid)
    END;
$_$;

CREATE FUNCTION content.valid_hosted_stage_target(catalogue uuid, source_key text, document_id uuid, revision_id uuid) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT
    AS $_$
  SELECT substring(uuid_send(document_id) FROM 11 FOR 2) = substring(uuid_send(revision_id) FROM 11 FOR 2)
    AND CASE
      WHEN source_key = 'book/' || catalogue::text THEN
        document_id <> catalogue AND
        substring(uuid_send(document_id) FROM 11 FOR 2) = substring(uuid_send(catalogue) FROM 11 FOR 2)
      WHEN source_key ~ '^thread/[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
        substring(uuid_send(document_id) FROM 11 FOR 2) =
        substring(uuid_send(substring(source_key FROM 8)::uuid) FROM 11 FOR 2)
      ELSE false
    END;
$_$;

CREATE FUNCTION content.valid_review_citations(stored jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $_$
DECLARE
  citations jsonb := CASE WHEN jsonb_typeof(stored) = 'object' THEN jsonb_build_array(stored) ELSE stored END;
  citation jsonb;
  questions text[] := '{}';
BEGIN
  IF jsonb_typeof(citations) <> 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(citations) NOT BETWEEN 1 AND 5 THEN
    RETURN false;
  END IF;
  FOR citation IN SELECT value FROM jsonb_array_elements(citations) LOOP
    IF jsonb_typeof(citation) <> 'object' THEN RETURN false; END IF;
    IF NOT citation ?& ARRAY['questionId','units','revision']
       OR citation - ARRAY['questionId','units','revision'] <> '{}'::jsonb
       OR jsonb_typeof(citation->'questionId') <> 'string'
       OR citation->>'questionId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR citation->>'questionId' = ANY(questions)
       OR jsonb_typeof(citation->'units') <> 'number' OR citation->>'units' !~ '^(0|[1-9][0-9]{0,3})$'
       OR jsonb_typeof(citation->'revision') <> 'number' OR citation->>'revision' !~ '^[1-9][0-9]{0,9}$' THEN
      RETURN false;
    END IF;
    IF (citation->>'units')::numeric > 4096 OR (citation->>'revision')::numeric > 2147483647 THEN
      RETURN false;
    END IF;
    questions := array_append(questions, citation->>'questionId');
  END LOOP;
  RETURN true;
END;
$_$;

CREATE TABLE content.account_erasure_progress (
    job_id uuid DEFAULT gen_random_uuid() NOT NULL,
    route integer NOT NULL,
    account_id uuid NOT NULL,
    step bigint DEFAULT 0 NOT NULL,
    phase text NOT NULL,
    cursor jsonb,
    manuscript_page jsonb,
    authored_page uuid[],
    party_page jsonb,
    erased_at timestamp with time zone NOT NULL,
    content_found boolean DEFAULT false NOT NULL,
    delivery_found boolean DEFAULT false NOT NULL,
    phase_pending boolean DEFAULT false NOT NULL,
    statements_kept_until timestamp with time zone,
    CONSTRAINT account_erasure_progress_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_erasure_progress_erased_at_check CHECK (isfinite(erased_at)),
    CONSTRAINT account_erasure_progress_phase_check CHECK ((phase = ANY (ARRAY['close'::text, 'favorites'::text, 'slow-mode'::text, 'publication-shadow'::text, 'authored'::text, 'manuscripts'::text, 'knowledge'::text, 'video'::text, 'uploads'::text, 'reactions'::text, 'poll-ballots'::text, 'moderation'::text, 'notices'::text, 'proof'::text, 'complete'::text]))),
    CONSTRAINT account_erasure_progress_statements_kept_until_check CHECK (((statements_kept_until IS NULL) OR isfinite(statements_kept_until))),
    CONSTRAINT account_erasure_progress_step_check CHECK ((step >= 0)),
    CONSTRAINT account_erasure_progress_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE content.account_erasure_statement (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    due_at timestamp with time zone NOT NULL,
    owner_route integer NOT NULL,
    decision_id uuid NOT NULL,
    CONSTRAINT account_erasure_statement_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_erasure_statement_check1 CHECK ((owner_route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT account_erasure_statement_due_at_check CHECK (isfinite(due_at)),
    CONSTRAINT account_erasure_statement_owner_route_check CHECK ((owner_route BETWEEN 0 AND 65535)),
    CONSTRAINT account_erasure_statement_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT account_erasure_statement_pkey PRIMARY KEY (route, account_id, due_at, decision_id)
);

CREATE TABLE content.account_upload (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    phase text NOT NULL,
    id uuid NOT NULL,
    CONSTRAINT account_upload_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_upload_phase_check CHECK ((phase = ANY (ARRAY['media'::text, 'fields'::text]))),
    CONSTRAINT account_upload_pkey PRIMARY KEY (route, account_id, phase, id)
);

CREATE TABLE content.author_item (
    route integer NOT NULL,
    author_account_id uuid NOT NULL,
    item_kind text NOT NULL,
    item_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    thread_kind text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    draft_state text DEFAULT 'unknown'::text NOT NULL,
    draft_revision_id uuid,
    draft_language text,
    hosted_catalogue boolean DEFAULT false NOT NULL,
    CONSTRAINT author_item_check CHECK ((route = ((get_byte(uuid_send(author_account_id), 10) * 256) + get_byte(uuid_send(author_account_id), 11)))),
    CONSTRAINT author_item_check1 CHECK ((((item_kind = 'thread'::text) AND (item_id = thread_id)) OR ((item_kind = 'post'::text) AND (item_id <> thread_id)))),
    CONSTRAINT author_item_check2 CHECK (((get_byte(uuid_send(item_id), 10) = get_byte(uuid_send(thread_id), 10)) AND (get_byte(uuid_send(item_id), 11) = get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT author_item_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT author_item_draft_language_check CHECK ((octet_length(draft_language) <= 256)),
    CONSTRAINT author_item_draft_state_check CHECK ((draft_state = ANY (ARRAY['unknown'::text, 'draft'::text, 'other'::text]))),
    CONSTRAINT author_item_item_kind_check CHECK ((item_kind = ANY (ARRAY['thread'::text, 'post'::text]))),
    CONSTRAINT author_item_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT author_item_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT author_item_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT author_item_thread_kind_check CHECK ((thread_kind = ANY (ARRAY['discussion'::text, 'review'::text]))),
    CONSTRAINT author_item_pkey PRIMARY KEY (route, author_account_id, item_kind, item_id)
);

CREATE TABLE content.authored_field (
    route integer NOT NULL,
    id uuid NOT NULL,
    subject uuid NOT NULL,
    candidate uuid NOT NULL,
    revision bigint NOT NULL,
    author_account_id uuid,
    body bytea,
    body_sha256 bytea NOT NULL,
    licence text NOT NULL,
    language text NOT NULL,
    availability text NOT NULL,
    recorded_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    recorded_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    anchor uuid,
    CONSTRAINT authored_field_anchor_route_check CHECK (((anchor IS NULL) OR (route = ((get_byte(uuid_send(anchor), 10) * 256) + get_byte(uuid_send(anchor), 11))))),
    CONSTRAINT authored_field_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT authored_field_body_digest CHECK ((body_sha256 = sha256(body))),
    CONSTRAINT authored_field_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT authored_field_body_size CHECK ((octet_length(body) <= 2097152)),
    CONSTRAINT authored_field_check CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT authored_field_check1 CHECK ((route = ((get_byte(uuid_send(subject), 10) * 256) + get_byte(uuid_send(subject), 11)))),
    CONSTRAINT authored_field_check2 CHECK ((route = ((get_byte(uuid_send(candidate), 10) * 256) + get_byte(uuid_send(candidate), 11)))),
    CONSTRAINT authored_field_check3 CHECK ((((availability = 'available'::text) AND (body IS NOT NULL)) OR ((availability = 'erased'::text) AND (body IS NULL)))),
    CONSTRAINT authored_field_language_check CHECK ((length(language) BETWEEN 1 AND 128)),
    CONSTRAINT authored_field_licence_check CHECK ((length(licence) BETWEEN 1 AND 128)),
    CONSTRAINT authored_field_revision_check CHECK ((revision BETWEEN 1 AND '9007199254740991'::bigint)),
    CONSTRAINT authored_field_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT authored_field_pkey PRIMARY KEY (route, id)
);
ALTER TABLE ONLY content.authored_field ALTER COLUMN body SET COMPRESSION lz4;

CREATE TABLE content.authored_field_purge (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    revision bigint NOT NULL,
    deletion_generation text NOT NULL,
    source_version text NOT NULL,
    deletion_transaction_id text NOT NULL,
    deletion_committed_at timestamp with time zone NOT NULL,
    purge_after timestamp with time zone NOT NULL,
    CONSTRAINT authored_field_purge_check CHECK ((purge_after = (deletion_committed_at + '720:00:00'::interval))),
    CONSTRAINT authored_field_purge_check1 CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT authored_field_purge_check2 CHECK ((route = ((get_byte(uuid_send(candidate_id), 10) * 256) + get_byte(uuid_send(candidate_id), 11)))),
    CONSTRAINT authored_field_purge_deletion_committed_at_check CHECK (isfinite(deletion_committed_at)),
    CONSTRAINT authored_field_purge_deletion_generation_check CHECK ((length(deletion_generation) > 0)),
    CONSTRAINT authored_field_purge_deletion_transaction_id_check CHECK ((length(deletion_transaction_id) > 0)),
    CONSTRAINT authored_field_purge_purge_after_check CHECK (isfinite(purge_after)),
    CONSTRAINT authored_field_purge_revision_check CHECK ((revision BETWEEN 1 AND '9007199254740991'::bigint)),
    CONSTRAINT authored_field_purge_source_version_check CHECK ((length(source_version) > 0)),
    CONSTRAINT authored_field_purge_pkey PRIMARY KEY (route, document_id)
);

CREATE TABLE content.benchmark_entry (
    deleted_at timestamptz,
    version_id uuid NOT NULL,
    id uuid NOT NULL,
    author_id uuid NOT NULL,
    task integer NOT NULL,
    state text NOT NULL,
    release_id uuid NOT NULL,
    opponent_id uuid,
    payload jsonb NOT NULL,
    summary jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    CONSTRAINT benchmark_entry_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'running'::text, 'failed'::text, 'ready'::text]))),
    CONSTRAINT benchmark_entry_task_check CHECK ((task BETWEEN 0 AND 31)),
    CONSTRAINT benchmark_entry_pkey PRIMARY KEY (version_id, id)
);

CREATE TABLE content.benchmark_response (
    version_id uuid NOT NULL,
    target_id uuid NOT NULL,
    task integer NOT NULL,
    account_id uuid NOT NULL,
    value integer NOT NULL,
    CONSTRAINT benchmark_response_task_check CHECK ((task BETWEEN 0 AND 31)),
    CONSTRAINT benchmark_response_value_check CHECK ((value BETWEEN 1 AND 5)),
    CONSTRAINT benchmark_response_pkey PRIMARY KEY (version_id, target_id, task, account_id)
);

CREATE TABLE content.benchmark_version (
    deleted_at timestamptz,
    route integer NOT NULL,
    id uuid NOT NULL,
    owner_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    version text NOT NULL,
    public boolean NOT NULL,
    info jsonb NOT NULL,
    tasks jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT benchmark_version_check CHECK ((route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)))),
    CONSTRAINT benchmark_version_tasks_check CHECK ((jsonb_array_length(tasks) BETWEEN 1 AND 32)),
    CONSTRAINT benchmark_version_owner_id_subject_id_version_key UNIQUE (owner_id, subject_id, version),
    CONSTRAINT benchmark_version_pkey PRIMARY KEY (id)
);

CREATE TABLE content.catalogue_report_candidate (
    route integer NOT NULL,
    report_route integer NOT NULL,
    report_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    target_kind text DEFAULT 'subject'::text NOT NULL,
    CONSTRAINT catalogue_report_candidate_check CHECK ((report_route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT catalogue_report_candidate_report_route_check CHECK ((report_route BETWEEN 0 AND 65535)),
    CONSTRAINT catalogue_report_candidate_route_check CHECK ((route = 0)),
    CONSTRAINT catalogue_report_candidate_target_kind_check CHECK ((target_kind = ANY (ARRAY['subject'::text, 'realm'::text, 'account'::text, 'manuscript'::text]))),
    CONSTRAINT catalogue_report_candidate_pkey PRIMARY KEY (route, report_id)
);

CREATE TABLE content.community_poll (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    question text,
    closes_at timestamp with time zone,
    closed_at timestamp with time zone,
    realm_id uuid,
    directory_published boolean DEFAULT false NOT NULL,
    directory_ends_at timestamp with time zone GENERATED ALWAYS AS (COALESCE(LEAST(closed_at, closes_at), 'infinity'::timestamp with time zone)) STORED,
    CONSTRAINT community_poll_question_check CHECK (((char_length(question) BETWEEN 1 AND 500) AND (btrim(question) <> ''::text))),
    CONSTRAINT community_poll_pkey PRIMARY KEY (route, thread_id)
);

CREATE TABLE content.community_poll_ballot (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    account_id uuid NOT NULL,
    option_id uuid,
    revision integer NOT NULL,
    CONSTRAINT community_poll_ballot_revision_check CHECK ((revision > 0)),
    CONSTRAINT community_poll_ballot_pkey PRIMARY KEY (route, thread_id, account_id)
);

CREATE TABLE content.community_poll_ballot_locator (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    write_until timestamp with time zone,
    CONSTRAINT community_poll_ballot_locator_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT community_poll_ballot_locator_write_until_check CHECK (((write_until IS NULL) OR isfinite(write_until))),
    CONSTRAINT community_poll_ballot_locator_pkey PRIMARY KEY (route, account_id, thread_id)
);

CREATE TABLE content.community_poll_count (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    option_id uuid NOT NULL,
    shard smallint NOT NULL,
    count bigint NOT NULL,
    CONSTRAINT community_poll_count_count_check CHECK ((count >= 0)),
    CONSTRAINT community_poll_count_shard_check CHECK ((shard BETWEEN 0 AND 31)),
    CONSTRAINT community_poll_count_pkey PRIMARY KEY (route, thread_id, option_id, shard)
);

CREATE TABLE content.community_poll_option (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    option_id uuid NOT NULL,
    ordinal smallint NOT NULL,
    label text,
    subject_id uuid,
    CONSTRAINT community_poll_option_check CHECK ((num_nonnulls(label, subject_id) <= 1)),
    CONSTRAINT community_poll_option_check1 CHECK ((route = ((get_byte(uuid_send(option_id), 10) * 256) + get_byte(uuid_send(option_id), 11)))),
    CONSTRAINT community_poll_option_label_check CHECK (((label IS NULL) OR ((char_length(label) BETWEEN 1 AND 200) AND (btrim(label) <> ''::text)))),
    CONSTRAINT community_poll_option_ordinal_check CHECK ((ordinal BETWEEN 0 AND 15)),
    CONSTRAINT community_poll_option_pkey PRIMARY KEY (route, thread_id, option_id),
    CONSTRAINT community_poll_option_route_thread_id_ordinal_key UNIQUE (route, thread_id, ordinal),
    CONSTRAINT community_poll_option_route_thread_id_subject_id_key UNIQUE (route, thread_id, subject_id)
);

CREATE TABLE content.conversation (
    withdrawn_publication jsonb,
    deleted_at timestamptz,
    route integer NOT NULL,
    conversation_id uuid NOT NULL,
    owner_account_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    title text NOT NULL,
    message_count integer NOT NULL,
    draft jsonb NOT NULL,
    public_id uuid,
    publication_id uuid,
    publication jsonb,
    disclosed_title text,
    disclosed_count integer,
    disclosed_subjects uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT conversation_check CHECK ((route = ((get_byte(uuid_send(conversation_id), 10) * 256) + get_byte(uuid_send(conversation_id), 11)))),
    CONSTRAINT conversation_check1 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT conversation_check2 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT conversation_check3 CHECK ((num_nonnulls(public_id, publication_id, publication, disclosed_title, disclosed_count) = ANY (ARRAY[0, 5]))),
    CONSTRAINT conversation_disclosed_subjects_check CHECK ((cardinality(disclosed_subjects) <= 64)),
    CONSTRAINT conversation_message_count_check CHECK ((message_count BETWEEN 1 AND 2000)),
    CONSTRAINT conversation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT conversation_pkey PRIMARY KEY (route, conversation_id),
    CONSTRAINT conversation_public_id_key UNIQUE (public_id)
);

CREATE TABLE content.conversation_activity_board_frontier (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    generation bigint NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_event_seq integer NOT NULL,
    after_thread_id uuid,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT conversation_activity_board_frontier_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT conversation_activity_board_frontier_generation_check CHECK ((generation > 0)),
    CONSTRAINT conversation_activity_board_frontier_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT conversation_activity_board_frontier_source_event_seq_check CHECK ((source_event_seq BETWEEN 0 AND 999)),
    CONSTRAINT conversation_activity_board_frontier_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT conversation_activity_board_frontier_pkey PRIMARY KEY (route, board_id)
);

CREATE TABLE content.conversation_activity_episode (
    route integer NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    opening boolean NOT NULL,
    contributed_at timestamp with time zone,
    native_eligible boolean NOT NULL,
    security_revision bigint NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    included_generation bigint,
    source_event_seq integer DEFAULT 0 NOT NULL,
    coverage_state text DEFAULT 'uncovered'::text NOT NULL,
    coverage_generation bigint DEFAULT 1 NOT NULL,
    coverage_epoch integer DEFAULT 0 NOT NULL,
    coverage_position bigint DEFAULT 0 NOT NULL,
    coverage_event_seq integer DEFAULT 0 NOT NULL,
    coverage_reply_count bigint DEFAULT 0 NOT NULL,
    coverage_latest_post_id uuid,
    coverage_latest_at timestamp with time zone,
    coverage_thread_security_revision bigint,
    coverage_board_id uuid,
    coverage_board_security_revision bigint,
    coverage_board_generation bigint DEFAULT 0 CONSTRAINT conversation_activity_episod_coverage_board_generation_not_null NOT NULL,
    repair_generation bigint,
    repair_after_created_at timestamp with time zone,
    repair_after_post_id uuid,
    repair_through_created_at timestamp with time zone,
    repair_through_post_id uuid,
    repair_pending_since timestamp with time zone,
    repair_restarts bigint,
    repair_source_epoch integer,
    repair_source_position bigint,
    CONSTRAINT conversation_activity_episode_check CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT conversation_activity_episode_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT conversation_activity_episode_contributed_at_check CHECK (((contributed_at IS NULL) OR isfinite(contributed_at))),
    CONSTRAINT conversation_activity_episode_coverage_board_generation_check CHECK ((coverage_board_generation >= 0)),
    CONSTRAINT conversation_activity_episode_coverage_count_check CHECK ((coverage_reply_count >= 0)),
    CONSTRAINT conversation_activity_episode_coverage_event_seq_check CHECK ((coverage_event_seq BETWEEN 0 AND 1000)),
    CONSTRAINT conversation_activity_episode_coverage_generation_check CHECK ((coverage_generation > 0)),
    CONSTRAINT conversation_activity_episode_coverage_latest_check CHECK (((coverage_latest_post_id IS NULL) = (coverage_latest_at IS NULL))),
    CONSTRAINT conversation_activity_episode_coverage_latest_route_check CHECK (((coverage_latest_post_id IS NULL) OR (route = ((get_byte(uuid_send(coverage_latest_post_id), 10) * 256) + get_byte(uuid_send(coverage_latest_post_id), 11))))),
    CONSTRAINT conversation_activity_episode_coverage_position_check CHECK ((coverage_position >= 0)),
    CONSTRAINT conversation_activity_episode_coverage_state_check CHECK ((coverage_state = ANY (ARRAY['uncovered'::text, 'repairing'::text, 'current'::text, 'unrecoverable'::text]))),
    CONSTRAINT conversation_activity_episode_repair_cursor_check CHECK (((repair_after_created_at IS NULL) = (repair_after_post_id IS NULL))),
    CONSTRAINT conversation_activity_episode_repair_end_check CHECK (((repair_through_created_at IS NULL) = (repair_through_post_id IS NULL))),
    CONSTRAINT conversation_activity_episode_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT conversation_activity_episode_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT conversation_activity_episode_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT conversation_activity_episode_source_event_seq_check CHECK ((source_event_seq BETWEEN 0 AND 999)),
    CONSTRAINT conversation_activity_episode_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT conversation_activity_episode_pkey PRIMARY KEY (route, post_id)
);

CREATE TABLE content.conversation_activity_repair_frontier (
    partition_no integer NOT NULL,
    cut_epoch integer NOT NULL,
    cut_position bigint NOT NULL,
    after_route integer,
    after_thread_id uuid,
    complete boolean DEFAULT false NOT NULL,
    repair_after_route integer,
    repair_after_thread_id uuid,
    CONSTRAINT conversation_activity_repair_frontier_check CHECK (((after_route IS NULL) = (after_thread_id IS NULL))),
    CONSTRAINT conversation_activity_repair_frontier_check1 CHECK (((repair_after_route IS NULL) = (repair_after_thread_id IS NULL))),
    CONSTRAINT conversation_activity_repair_frontier_check2 CHECK (((after_route IS NULL) OR ((after_route >= (partition_no * 16)) AND (after_route <= ((partition_no * 16) + 15))))),
    CONSTRAINT conversation_activity_repair_frontier_check3 CHECK (((repair_after_route IS NULL) OR ((repair_after_route >= (partition_no * 16)) AND (repair_after_route <= ((partition_no * 16) + 15))))),
    CONSTRAINT conversation_activity_repair_frontier_cut_epoch_check CHECK ((cut_epoch > 0)),
    CONSTRAINT conversation_activity_repair_frontier_cut_position_check CHECK ((cut_position >= 0)),
    CONSTRAINT conversation_activity_repair_frontier_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE content.conversation_notice_mute (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    unmuted_at timestamp with time zone,
    mute_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT conversation_notice_mute_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT conversation_notice_mute_unmuted_at_check CHECK (isfinite(unmuted_at)),
    CONSTRAINT conversation_notice_mute_pkey PRIMARY KEY (route, account_id, thread_id)
);

CREATE TABLE content.conversation_subject (
    subject_id uuid NOT NULL,
    public_id uuid NOT NULL,
    role text NOT NULL,
    CONSTRAINT conversation_subject_role_check CHECK ((role = ANY (ARRAY['about'::text, 'generatedBy'::text, 'participant'::text, 'application'::text, 'any'::text]))),
    CONSTRAINT conversation_subject_pkey PRIMARY KEY (subject_id, role, public_id)
);

CREATE TABLE content.creator_edition (
    route integer NOT NULL,
    creator_account_id uuid NOT NULL,
    edition_id uuid NOT NULL,
    CONSTRAINT creator_edition_check CHECK ((route = ((get_byte(uuid_send(creator_account_id), 10) * 256) + get_byte(uuid_send(creator_account_id), 11)))),
    CONSTRAINT creator_edition_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT creator_edition_pkey PRIMARY KEY (route, creator_account_id, edition_id)
);

-- Realm-home identities only. Related pairs are ordered, duplicates point to the canonical Thread.
CREATE TABLE content.discussion_link (
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    duplicate boolean NOT NULL,
    link_id uuid NOT NULL,
    PRIMARY KEY (route, realm_id, source_id, target_id),
    CHECK (route = get_byte(uuid_send(realm_id), 10) * 256 + get_byte(uuid_send(realm_id), 11)),
    CHECK (route = get_byte(uuid_send(link_id), 10) * 256 + get_byte(uuid_send(link_id), 11)),
    CHECK (source_id <> target_id AND (duplicate OR source_id < target_id))
);
CREATE UNIQUE INDEX discussion_link_pair ON content.discussion_link
    (route, realm_id, (LEAST(source_id, target_id)), (GREATEST(source_id, target_id)));
CREATE UNIQUE INDEX discussion_link_canonical ON content.discussion_link
    (route, realm_id, source_id) WHERE duplicate;
CREATE INDEX discussion_link_reverse ON content.discussion_link
    (route, realm_id, target_id, source_id);
CREATE INDEX discussion_link_duplicates ON content.discussion_link
    (route, realm_id, target_id) WHERE duplicate;

-- An existing candidate can move across a saved seek even when this reader
-- cannot see the reply. Keep one witness per source, independent of list size.
CREATE TABLE content.discussion_order_generation (
    route integer NOT NULL,
    owner_kind text NOT NULL CHECK (owner_kind IN ('board', 'subject')),
    owner_id uuid NOT NULL,
    generation uuid NOT NULL DEFAULT gen_random_uuid(),
    CHECK (route = get_byte(uuid_send(owner_id), 10) * 256 + get_byte(uuid_send(owner_id), 11)),
    PRIMARY KEY (route, owner_kind, owner_id)
);

CREATE FUNCTION content.record_discussion_order_move() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    source_id uuid;
BEGIN
    IF TG_ARGV[0] = 'board' THEN
        source_id := NEW.board_id;
    ELSE
        source_id := NEW.subject_id;
    END IF;
    INSERT INTO content.discussion_order_generation (route, owner_kind, owner_id)
    VALUES (NEW.route, TG_ARGV[0], source_id)
    ON CONFLICT (route, owner_kind, owner_id) DO UPDATE SET generation = EXCLUDED.generation;
    RETURN NULL;
END;
$$;

CREATE TABLE content.discussion_view (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    view_id uuid NOT NULL,
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 20),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    realm_id uuid NOT NULL,
    board_id uuid NOT NULL,
    selection jsonb NOT NULL CHECK (jsonb_typeof(selection) = 'object' AND octet_length(selection::text) <= 4096),
    revision integer NOT NULL CHECK (revision > 0),
    enrolled_at timestamp with time zone,
    CHECK (route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11))),
    CHECK (route = ((get_byte(uuid_send(view_id), 10) * 256) + get_byte(uuid_send(view_id), 11))),
    CHECK (enrolled_at IS NULL OR isfinite(enrolled_at)),
    trashed boolean NOT NULL DEFAULT false,
    CHECK (NOT trashed OR enrolled_at IS NULL),
    PRIMARY KEY (route, account_id, view_id)
);

CREATE UNIQUE INDEX discussion_view_active_slot ON content.discussion_view(route,account_id,slot) WHERE NOT trashed;
CREATE UNIQUE INDEX discussion_view_active_name ON content.discussion_view(route,account_id,name) WHERE NOT trashed;

-- One necessary anchor for a conjunction, one range per alternative for a union.
CREATE TABLE content.discussion_view_alert (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    view_id uuid NOT NULL,
    board_id uuid NOT NULL,
    anchor_id uuid NOT NULL,
    enrolled_at timestamp with time zone NOT NULL CHECK (isfinite(enrolled_at)),
    signal text NOT NULL CHECK (signal IN ('opening', 'approval', 'reply', 'answer')),
    PRIMARY KEY (route, account_id, view_id, signal, anchor_id),
    FOREIGN KEY (route, account_id, view_id) REFERENCES content.discussion_view(route, account_id, view_id) ON DELETE CASCADE
);

CREATE INDEX discussion_view_alert_fanout ON content.discussion_view_alert (board_id, signal, anchor_id, enrolled_at, view_id) INCLUDE (route, account_id);

CREATE TABLE content.discussion_list (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    slot smallint NOT NULL,
    version uuid NOT NULL,
    title text NOT NULL,
    realm_ids uuid[] NOT NULL,
    CONSTRAINT discussion_list_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT discussion_list_realm_ids_check CHECK (((array_ndims(realm_ids) = 1) AND (cardinality(realm_ids) BETWEEN 1 AND 4) AND (array_position(realm_ids, NULL::uuid) IS NULL))),
    CONSTRAINT discussion_list_slot_check CHECK ((slot BETWEEN 1 AND 8)),
    CONSTRAINT discussion_list_title_check CHECK ((char_length(title) BETWEEN 1 AND 64)),
    deletion_id uuid,
    CONSTRAINT discussion_list_pkey PRIMARY KEY (route, account_id, version)
);
CREATE UNIQUE INDEX discussion_list_active ON content.discussion_list (route, account_id, slot)
    WHERE deletion_id IS NULL;

CREATE TABLE content.edition (
    route integer NOT NULL,
    edition_id uuid NOT NULL,
    creator_account_id uuid NOT NULL,
    target_subject_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    licence text NOT NULL,
    state text NOT NULL,
    security_revision bigint NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT edition_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT edition_check CHECK ((route = ((get_byte(uuid_send(edition_id), 10) * 256) + get_byte(uuid_send(edition_id), 11)))),
    CONSTRAINT edition_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT edition_check2 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT edition_check3 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT edition_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT edition_licence_check CHECK ((char_length(licence) BETWEEN 1 AND 128)),
    CONSTRAINT edition_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT edition_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT edition_state_check CHECK ((state = ANY (ARRAY['draft'::text, 'published'::text, 'unpublished'::text]))),
    CONSTRAINT edition_pkey PRIMARY KEY (route, edition_id)
);

CREATE TABLE content.edition_publication (
    route integer NOT NULL,
    operation_id uuid NOT NULL,
    edition_id uuid NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    initiator_account_id uuid NOT NULL,
    actor_client_id text NOT NULL,
    actor_scopes text[] NOT NULL,
    actor_requested_by text,
    actor_authn_epoch bigint NOT NULL,
    original_minimum_authn_epoch text NOT NULL,
    original_operator_account_id uuid,
    original_delegation_transaction_id uuid,
    original_delegation_issued_valid text,
    source_digest text NOT NULL,
    creation_idempotency_key text NOT NULL,
    creation_request_digest text NOT NULL,
    CONSTRAINT edition_publication_actor_authn_epoch_check CHECK ((actor_authn_epoch > 0)),
    CONSTRAINT edition_publication_actor_scopes_check CHECK ((cardinality(actor_scopes) <= 512)),
    CONSTRAINT edition_publication_check CHECK ((route = ((get_byte(uuid_send(operation_id), 10) * 256) + get_byte(uuid_send(operation_id), 11)))),
    CONSTRAINT edition_publication_check1 CHECK ((((actor_requested_by IS NULL) AND (original_delegation_transaction_id IS NULL) AND (original_delegation_issued_valid IS NULL)) OR ((actor_requested_by IS NOT NULL) AND (original_delegation_transaction_id IS NOT NULL) AND (original_delegation_issued_valid IS NOT NULL)))),
    CONSTRAINT edition_publication_creation_request_digest_check CHECK ((creation_request_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT edition_publication_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT edition_publication_pkey PRIMARY KEY (route, operation_id),
    CONSTRAINT edition_publication_route_edition_id_key UNIQUE (route, edition_id)
);

CREATE TABLE content.erasure_fence (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    closed_at timestamp with time zone,
    CONSTRAINT erasure_fence_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT erasure_fence_closed_at_check CHECK (((closed_at IS NULL) OR isfinite(closed_at))),
    CONSTRAINT erasure_fence_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE content.erasure_page_receipt (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    kind text NOT NULL,
    page_key bytea NOT NULL,
    digest bytea NOT NULL,
    response jsonb NOT NULL,
    CONSTRAINT erasure_page_receipt_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT erasure_page_receipt_digest_check CHECK ((octet_length(digest) = 32)),
    CONSTRAINT erasure_page_receipt_kind_check CHECK ((kind = ANY (ARRAY['titles'::text, 'links'::text]))),
    CONSTRAINT erasure_page_receipt_page_key_check CHECK ((octet_length(page_key) = 32)),
    CONSTRAINT erasure_page_receipt_response_check CHECK ((octet_length((response)::text) <= 65536)),
    CONSTRAINT erasure_page_receipt_pkey PRIMARY KEY (route, resource_id, kind, page_key)
);

CREATE TABLE content.favorite (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    favorite_id uuid NOT NULL,
    target_family text NOT NULL,
    target_id uuid NOT NULL,
    note text,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    ranked_at timestamp with time zone NOT NULL,
    audience text DEFAULT 'private'::text NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT favorite_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT favorite_audience_check CHECK ((audience = ANY (ARRAY['public'::text, 'private'::text]))),
    CONSTRAINT favorite_id_route_check CHECK ((route = ((get_byte(uuid_send(favorite_id), 10) * 256) + get_byte(uuid_send(favorite_id), 11)))),
    CONSTRAINT favorite_note_check CHECK ((char_length(note) <= 1000)),
    CONSTRAINT favorite_target_family_check CHECK ((target_family = ANY (ARRAY['subject'::text, 'thread'::text, 'post'::text, 'realm'::text, 'zone'::text, 'collection'::text, 'conversation'::text]))),
    CONSTRAINT favorite_time_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND isfinite(ranked_at) AND (updated_at >= created_at) AND (ranked_at >= created_at))),
    CONSTRAINT favorite_pkey PRIMARY KEY (route, account_id, favorite_id)
);

CREATE TABLE content.feed_activity (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    target_type text NOT NULL,
    target_id uuid NOT NULL,
    activity_id text NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    activity jsonb NOT NULL,
    CONSTRAINT feed_activity_activity_id_check CHECK ((octet_length(activity_id) <= 512)),
    CONSTRAINT feed_activity_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT feed_activity_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT feed_activity_target_type_check CHECK ((target_type = ANY (ARRAY['subject'::text, 'collection'::text, 'realm'::text, 'realm_category'::text]))),
    CONSTRAINT feed_activity_pkey PRIMARY KEY (route, target_type, target_id, activity_id)
);

COMMENT ON TABLE content.feed_activity IS 'Body-free retained candidate references. The original owner and current follow authorize every read.';

CREATE TABLE content.feed_inbox (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    account_id uuid NOT NULL,
    activity_id text NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    activity jsonb NOT NULL,
    CONSTRAINT feed_inbox_activity_id_check CHECK ((octet_length(activity_id) <= 512)),
    CONSTRAINT feed_inbox_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT feed_inbox_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT feed_inbox_pkey PRIMARY KEY (route, account_id, activity_id)
);

COMMENT ON TABLE content.feed_inbox IS 'Private recent candidate inbox, capped at 2000 references and read only within 30 days. No discovery authority.';

CREATE TABLE content.hosted_catalogue (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    thread_id uuid,
    manuscript_id uuid,
    head_revision_id uuid NOT NULL,
    publication_id uuid,
    CONSTRAINT hosted_catalogue_check CHECK ((((thread_id IS NOT NULL) AND (manuscript_id IS NULL)) OR ((thread_id IS NULL) AND (manuscript_id IS NOT NULL) AND (manuscript_id = catalogue_id)))),
    CONSTRAINT hosted_catalogue_check1 CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_catalogue_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT hosted_catalogue_pkey PRIMARY KEY (route, catalogue_id)
);

CREATE TABLE content.hosted_catalogue_subject (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    active boolean NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT hosted_catalogue_subject_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT hosted_catalogue_subject_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT hosted_catalogue_subject_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT hosted_catalogue_subject_pkey PRIMARY KEY (route, subject_id, catalogue_id)
);

CREATE TABLE content.hosted_chapter_language_binding (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    draft_start bigint NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    version bigint NOT NULL,
    title text,
    target jsonb,
    title_redacted boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_chapter_language_binding_check CHECK (((target IS NULL) OR (content.valid_hosted_language_target(catalogue_id, target) IS TRUE))),
    CONSTRAINT hosted_chapter_language_binding_check1 CHECK ((((target IS NULL) AND (title IS NULL) AND (NOT title_redacted)) OR ((target IS NOT NULL) AND (((title IS NOT NULL) AND (NOT title_redacted)) OR ((title IS NULL) AND title_redacted))))),
    CONSTRAINT hosted_chapter_language_binding_title_check CHECK ((length(title) BETWEEN 1 AND 256)),
    CONSTRAINT hosted_chapter_language_binding_version_check CHECK ((version >= draft_start)),
    CONSTRAINT hosted_chapter_language_binding_pkey PRIMARY KEY (route, catalogue_id, occurrence_id, language, version)
);

CREATE TABLE content.hosted_chapter_language_key (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    draft_start bigint NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    first_version bigint NOT NULL,
    CONSTRAINT hosted_chapter_language_key_first_version_check CHECK (((draft_start > 0) AND (first_version >= draft_start))),
    CONSTRAINT hosted_chapter_language_key_language_check CHECK ((length(language) BETWEEN 1 AND 63)),
    CONSTRAINT hosted_chapter_language_key_pkey PRIMARY KEY (route, catalogue_id, occurrence_id, draft_start, language)
);

CREATE TABLE content.hosted_chapter_language_namespace (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    namespace_id uuid NOT NULL,
    stage_id uuid,
    state text DEFAULT 'open'::text NOT NULL,
    publication_id uuid,
    CONSTRAINT hosted_chapter_language_namespace_check CHECK (((stage_id IS NULL) OR (stage_id = namespace_id))),
    CONSTRAINT hosted_chapter_language_namespace_check1 CHECK ((((state = 'published'::text) AND (publication_id IS NOT NULL) AND (stage_id IS NULL)) OR ((state <> 'published'::text) AND (publication_id IS NULL)))),
    CONSTRAINT hosted_chapter_language_namespace_state_check CHECK ((state = ANY (ARRAY['open'::text, 'sealed'::text, 'published'::text]))),
    CONSTRAINT hosted_chapter_language_namespace_pkey PRIMARY KEY (route, catalogue_id, namespace_id)
);

CREATE TABLE content.hosted_chapter_language_snapshot (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    namespace_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    first_version bigint NOT NULL,
    title text,
    title_redacted boolean DEFAULT false NOT NULL,
    target jsonb NOT NULL,
    CONSTRAINT hosted_chapter_language_snapshot_check CHECK ((content.valid_hosted_language_target(catalogue_id, target) IS TRUE)),
    CONSTRAINT hosted_chapter_language_snapshot_check1 CHECK (((title_redacted AND (title IS NULL)) OR ((NOT title_redacted) AND (title IS NOT NULL) AND (length(title) BETWEEN 1 AND 256)))),
    CONSTRAINT hosted_chapter_language_snapshot_first_version_check CHECK ((first_version >= 0)),
    CONSTRAINT hosted_chapter_language_snapshot_language_check CHECK ((length(language) BETWEEN 1 AND 63)),
    CONSTRAINT hosted_chapter_language_snapshot_pkey PRIMARY KEY (route, catalogue_id, namespace_id, occurrence_id, language)
);

CREATE SEQUENCE content.hosted_chapter_language_version
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE content.hosted_chapter_purchase_binding (
    route integer NOT NULL,
    benefit_id uuid NOT NULL,
    benefit_kind text NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    withdrawn boolean DEFAULT false NOT NULL,
    chapter_id uuid NOT NULL,
    creator_account_id uuid NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    publication_revision_id uuid CONSTRAINT hosted_chapter_purchase_bindin_publication_revision_id_not_null NOT NULL,
    occurrence_id uuid NOT NULL,
    body_language text NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    body_revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    CONSTRAINT hosted_chapter_purchase_binding_benefit_kind_check CHECK ((benefit_kind = ANY (ARRAY['content-post'::text, 'content-edition'::text]))),
    CONSTRAINT hosted_chapter_purchase_binding_body_language_check CHECK ((char_length(body_language) BETWEEN 1 AND 63)),
    CONSTRAINT hosted_chapter_purchase_binding_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT hosted_chapter_purchase_binding_check CHECK (((benefit_kind <> 'content-post'::text) OR (benefit_id = post_id))),
    CONSTRAINT hosted_chapter_purchase_binding_check1 CHECK (((route = ((get_byte(uuid_send(benefit_id), 10) * 256) + get_byte(uuid_send(benefit_id), 11))) AND (SUBSTRING(uuid_send(benefit_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(post_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(body_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(publication_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(occurrence_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(work_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(programme_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(work_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(chapter_id) FROM 11 FOR 2)))),
    CONSTRAINT hosted_chapter_purchase_binding_revision_check CHECK ((revision > 0)),
    CONSTRAINT hosted_chapter_purchase_binding_pkey PRIMARY KEY (route, benefit_id)
);

CREATE TABLE content.hosted_chapter_release (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    set_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    first_publication_id uuid,
    released_at timestamp with time zone,
    candidate_generation_id uuid,
    candidate_sequence bigint,
    namespace_id uuid,
    CONSTRAINT hosted_chapter_release_check CHECK (((released_at IS NULL) = (first_publication_id IS NULL))),
    CONSTRAINT hosted_chapter_release_check1 CHECK (((candidate_generation_id IS NULL) = (candidate_sequence IS NULL))),
    CONSTRAINT hosted_chapter_release_check2 CHECK (((released_at IS NOT NULL) OR (candidate_generation_id IS NOT NULL) OR (namespace_id IS NOT NULL))),
    CONSTRAINT hosted_chapter_release_language_check CHECK ((length(language) <= 63)),
    CONSTRAINT hosted_chapter_release_released_at_check CHECK (isfinite(released_at)),
    CONSTRAINT hosted_chapter_release_pkey PRIMARY KEY (route, catalogue_id, set_id, language, occurrence_id)
);

CREATE TABLE content.hosted_occurrence (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    kind text NOT NULL,
    thread_id uuid,
    post_id uuid,
    document_id uuid,
    CONSTRAINT hosted_occurrence_check CHECK ((((kind = 'part'::text) AND (thread_id IS NULL) AND (post_id IS NULL) AND (document_id IS NULL)) OR ((kind = 'chapter'::text) AND (thread_id IS NOT NULL) AND (post_id IS NOT NULL) AND (document_id IS NULL)) OR ((kind = 'chapter'::text) AND (thread_id IS NULL) AND (post_id IS NULL) AND (document_id IS NOT NULL) AND (document_id <> catalogue_id)))),
    CONSTRAINT hosted_occurrence_check1 CHECK (((thread_id IS NULL) OR (((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)) = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11))))),
    CONSTRAINT hosted_occurrence_check2 CHECK ((route = ((get_byte(uuid_send(occurrence_id), 10) * 256) + get_byte(uuid_send(occurrence_id), 11)))),
    CONSTRAINT hosted_occurrence_kind_check CHECK ((kind = ANY (ARRAY['part'::text, 'chapter'::text]))),
    CONSTRAINT hosted_occurrence_pkey PRIMARY KEY (route, catalogue_id, occurrence_id)
);

CREATE TABLE content.hosted_occurrence_state_version (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    sequence bigint NOT NULL,
    parent_occurrence_id uuid,
    subtree_size bigint NOT NULL,
    occurrence_state jsonb,
    is_deleted boolean NOT NULL,
    subtree_height smallint,
    title_redacted boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_occurrence_private_title_tombstone CHECK (((NOT title_redacted) OR (NOT (occurrence_state IS DISTINCT FROM content.redact_hosted_ordered_title(occurrence_state, false))))),
    CONSTRAINT hosted_occurrence_state_depth_bounds CHECK (((subtree_height IS NULL) OR (subtree_height BETWEEN 0 AND 16))),
    CONSTRAINT hosted_occurrence_state_version_check CHECK (((is_deleted AND (occurrence_state IS NULL) AND (parent_occurrence_id IS NULL) AND (subtree_size = 0)) OR ((NOT is_deleted) AND (occurrence_state IS NOT NULL) AND (subtree_size > 0)))),
    CONSTRAINT hosted_occurrence_state_version_check1 CHECK ((route = ((get_byte(uuid_send(occurrence_id), 10) * 256) + get_byte(uuid_send(occurrence_id), 11)))),
    CONSTRAINT hosted_occurrence_state_version_check2 CHECK (((parent_occurrence_id IS NULL) OR (route = ((get_byte(uuid_send(parent_occurrence_id), 10) * 256) + get_byte(uuid_send(parent_occurrence_id), 11))))),
    CONSTRAINT hosted_occurrence_state_version_sequence_check CHECK ((sequence >= 0)),
    CONSTRAINT hosted_occurrence_state_version_subtree_size_check CHECK ((subtree_size >= 0)),
    CONSTRAINT hosted_occurrence_state_version_pkey PRIMARY KEY (route, catalogue_id, generation_id, occurrence_id, sequence)
);

CREATE TABLE content.hosted_order_node_version (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    index_kind text NOT NULL,
    node_id uuid NOT NULL,
    sequence bigint NOT NULL,
    tree_parent_id uuid,
    node_state jsonb,
    is_deleted boolean NOT NULL,
    subtree_height smallint,
    maximum_subtree_height smallint,
    maximum_subtree_occurrence_id uuid,
    title_redacted boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_node_private_title_tombstone CHECK (((NOT title_redacted) OR (NOT (node_state IS DISTINCT FROM content.redact_hosted_ordered_title(node_state, true))))),
    CONSTRAINT hosted_order_node_depth_bounds CHECK (((subtree_height IS NULL) OR (subtree_height BETWEEN 0 AND 16))),
    CONSTRAINT hosted_order_node_max_depth_bounds CHECK (((maximum_subtree_height IS NULL) OR (maximum_subtree_height BETWEEN 0 AND 16))),
    CONSTRAINT hosted_order_node_max_depth_pair CHECK ((((maximum_subtree_height IS NULL) AND (maximum_subtree_occurrence_id IS NULL)) OR ((maximum_subtree_height IS NOT NULL) AND (maximum_subtree_occurrence_id IS NOT NULL)))),
    CONSTRAINT hosted_order_node_version_check CHECK (((is_deleted AND (node_state IS NULL)) OR ((NOT is_deleted) AND (node_state IS NOT NULL)))),
    CONSTRAINT hosted_order_node_version_check1 CHECK ((route = ((get_byte(uuid_send(node_id), 10) * 256) + get_byte(uuid_send(node_id), 11)))),
    CONSTRAINT hosted_order_node_version_check2 CHECK (((tree_parent_id IS NULL) OR (route = ((get_byte(uuid_send(tree_parent_id), 10) * 256) + get_byte(uuid_send(tree_parent_id), 11))))),
    CONSTRAINT hosted_order_node_version_index_kind_check CHECK ((index_kind = ANY (ARRAY['sibling'::text, 'preorder'::text, 'chapter'::text]))),
    CONSTRAINT hosted_order_node_version_sequence_check CHECK ((sequence >= 0)),
    CONSTRAINT hosted_order_node_version_pkey PRIMARY KEY (route, catalogue_id, generation_id, index_kind, node_id, sequence)
);

CREATE TABLE content.hosted_owned_progress (
    singleton integer NOT NULL,
    after_route integer NOT NULL,
    after_catalogue uuid NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_owned_progress_after_route_check CHECK ((after_route BETWEEN 0 AND 65535)),
    CONSTRAINT hosted_owned_progress_singleton_check CHECK ((singleton = 0)),
    CONSTRAINT hosted_owned_progress_pkey PRIMARY KEY (singleton)
);

CREATE TABLE content.hosted_post_subject (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    CONSTRAINT hosted_post_subject_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT hosted_post_subject_pkey PRIMARY KEY (route, subject_id, thread_id)
);

CREATE TABLE content.hosted_publication_activation (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    initiator_account_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    pass_id uuid NOT NULL,
    activation_revision_id uuid NOT NULL,
    source_revision_id uuid NOT NULL,
    expected_head_revision_id uuid CONSTRAINT hosted_publication_activatio_expected_head_revision_id_not_null NOT NULL,
    expected_publication_id uuid,
    candidate_generation_id uuid NOT NULL,
    candidate_sequence bigint NOT NULL,
    candidate_preorder_root_id uuid,
    candidate_chapter_root_id uuid,
    candidate_placement_count bigint CONSTRAINT hosted_publication_activatio_candidate_placement_count_not_null NOT NULL,
    candidate_chapter_count bigint NOT NULL,
    target_after_source_key text COLLATE pg_catalog."C",
    target_after_document_id uuid,
    target_after_revision_id uuid,
    target_after_sha256 bytea,
    target_checked_count bigint DEFAULT 0 NOT NULL,
    target_total_count bigint NOT NULL,
    opening_source_key text COLLATE pg_catalog."C",
    opening_revision_id uuid,
    opening_sha256 bytea,
    opening_checked boolean DEFAULT false NOT NULL,
    state text NOT NULL,
    publication_id uuid,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT hosted_publication_activation_candidate_placement_count_check CHECK ((candidate_placement_count >= 0)),
    CONSTRAINT hosted_publication_activation_candidate_sequence_check CHECK ((candidate_sequence >= 0)),
    CONSTRAINT hosted_publication_activation_check CHECK ((candidate_chapter_count BETWEEN 0 AND candidate_placement_count)),
    CONSTRAINT hosted_publication_activation_check1 CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_activation_check10 CHECK ((route = ((get_byte(uuid_send(candidate_generation_id), 10) * 256) + get_byte(uuid_send(candidate_generation_id), 11)))),
    CONSTRAINT hosted_publication_activation_check11 CHECK (((candidate_preorder_root_id IS NULL) OR (route = ((get_byte(uuid_send(candidate_preorder_root_id), 10) * 256) + get_byte(uuid_send(candidate_preorder_root_id), 11))))),
    CONSTRAINT hosted_publication_activation_check12 CHECK (((candidate_chapter_root_id IS NULL) OR (route = ((get_byte(uuid_send(candidate_chapter_root_id), 10) * 256) + get_byte(uuid_send(candidate_chapter_root_id), 11))))),
    CONSTRAINT hosted_publication_activation_check13 CHECK ((((target_after_source_key IS NULL) AND (target_after_document_id IS NULL) AND (target_after_revision_id IS NULL) AND (target_after_sha256 IS NULL)) OR ((target_after_source_key IS NOT NULL) AND (target_after_document_id IS NOT NULL) AND (target_after_revision_id IS NOT NULL) AND (target_after_sha256 IS NOT NULL) AND (octet_length(target_after_sha256) = 32) AND content.valid_hosted_stage_target(catalogue_id, target_after_source_key, target_after_document_id, target_after_revision_id)))),
    CONSTRAINT hosted_publication_activation_check14 CHECK ((((NOT opening_checked) AND (opening_source_key IS NULL) AND (opening_revision_id IS NULL) AND (opening_sha256 IS NULL)) OR (opening_checked AND (opening_source_key IS NOT NULL) AND (opening_revision_id IS NOT NULL) AND (opening_sha256 IS NOT NULL) AND (octet_length(opening_sha256) = 32) AND (route = ((get_byte(uuid_send(opening_revision_id), 10) * 256) + get_byte(uuid_send(opening_revision_id), 11))) AND ((opening_source_key = ('book/'::text || (catalogue_id)::text)) OR content.valid_hosted_stage_target(catalogue_id, opening_source_key, catalogue_id, opening_revision_id))))),
    CONSTRAINT hosted_publication_activation_check15 CHECK (((publication_id IS NULL) OR (route = ((get_byte(uuid_send(publication_id), 10) * 256) + get_byte(uuid_send(publication_id), 11))))),
    CONSTRAINT hosted_publication_activation_check16 CHECK (((state = 'activated'::text) = ((publication_id IS NOT NULL) AND (completed_at IS NOT NULL)))),
    CONSTRAINT hosted_publication_activation_check2 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_activation_check4 CHECK ((route = ((get_byte(uuid_send(pass_id), 10) * 256) + get_byte(uuid_send(pass_id), 11)))),
    CONSTRAINT hosted_publication_activation_check5 CHECK ((route = ((get_byte(uuid_send(activation_revision_id), 10) * 256) + get_byte(uuid_send(activation_revision_id), 11)))),
    CONSTRAINT hosted_publication_activation_check6 CHECK ((route = ((get_byte(uuid_send(source_revision_id), 10) * 256) + get_byte(uuid_send(source_revision_id), 11)))),
    CONSTRAINT hosted_publication_activation_check7 CHECK ((route = ((get_byte(uuid_send(expected_head_revision_id), 10) * 256) + get_byte(uuid_send(expected_head_revision_id), 11)))),
    CONSTRAINT hosted_publication_activation_check8 CHECK ((expected_head_revision_id = source_revision_id)),
    CONSTRAINT hosted_publication_activation_check9 CHECK (((expected_publication_id IS NULL) OR (route = ((get_byte(uuid_send(expected_publication_id), 10) * 256) + get_byte(uuid_send(expected_publication_id), 11))))),
    CONSTRAINT hosted_publication_activation_completed_at_check CHECK (((completed_at IS NULL) OR isfinite(completed_at))),
    CONSTRAINT hosted_publication_activation_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_activation_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_publication_activation_state_check CHECK ((state = ANY (ARRAY['checking'::text, 'ready'::text, 'restart'::text, 'activated'::text]))),
    CONSTRAINT hosted_publication_activation_target_checked_count_check CHECK ((target_checked_count >= 0)),
    CONSTRAINT hosted_publication_activation_target_total_count_check CHECK ((target_total_count >= 1)),
    CONSTRAINT hosted_publication_activation_updated_at_check CHECK (isfinite(updated_at)),
    CONSTRAINT hosted_publication_activation_pkey PRIMARY KEY (route, catalogue_id, stage_id),
    CONSTRAINT hosted_publication_activation_route_catalogue_id_pass_id_key UNIQUE (route, catalogue_id, pass_id)
);

CREATE TABLE content.hosted_publication_activation_dependency (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    pass_id uuid NOT NULL,
    home_no integer NOT NULL,
    generation uuid NOT NULL,
    epoch bigint NOT NULL,
    observation_count bigint CONSTRAINT hosted_publication_activation_depend_observation_count_not_null NOT NULL,
    CONSTRAINT hosted_publication_activation_dependenc_observation_count_check CHECK ((observation_count > 0)),
    CONSTRAINT hosted_publication_activation_dependency_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_activation_dependency_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_activation_dependency_check2 CHECK ((route = ((get_byte(uuid_send(pass_id), 10) * 256) + get_byte(uuid_send(pass_id), 11)))),
    CONSTRAINT hosted_publication_activation_dependency_epoch_check CHECK ((epoch >= 0)),
    CONSTRAINT hosted_publication_activation_dependency_home_no_check CHECK ((home_no BETWEEN 0 AND 4095)),
    CONSTRAINT hosted_publication_activation_dependency_pkey PRIMARY KEY (route, catalogue_id, stage_id, pass_id, home_no)
);

CREATE TABLE content.hosted_publication_activation_vector (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    pass_id uuid NOT NULL,
    home_no integer NOT NULL,
    generation uuid NOT NULL,
    epoch bigint NOT NULL,
    CONSTRAINT hosted_publication_activation_vector_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_activation_vector_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_activation_vector_check2 CHECK ((route = ((get_byte(uuid_send(pass_id), 10) * 256) + get_byte(uuid_send(pass_id), 11)))),
    CONSTRAINT hosted_publication_activation_vector_epoch_check CHECK ((epoch >= 0)),
    CONSTRAINT hosted_publication_activation_vector_home_no_check CHECK ((home_no BETWEEN 0 AND 4095)),
    CONSTRAINT hosted_publication_activation_vector_pkey PRIMARY KEY (route, catalogue_id, stage_id, pass_id, home_no)
);

CREATE TABLE content.hosted_publication_language_progress (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    after_source_order bigint DEFAULT '-1'::integer CONSTRAINT hosted_publication_language_progres_after_source_order_not_null NOT NULL,
    after_language_version bigint,
    after_language text COLLATE pg_catalog."C",
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_publication_language_progress_check CHECK (((after_language_version IS NULL) = (after_language IS NULL))),
    CONSTRAINT hosted_publication_language_progress_pkey PRIMARY KEY (route, catalogue_id, stage_id)
);

CREATE TABLE content.hosted_publication_language_target (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    source_key text NOT NULL COLLATE pg_catalog."C",
    document_id uuid NOT NULL,
    target_revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    occurrence_id uuid NOT NULL,
    CONSTRAINT hosted_publication_language_target_pkey PRIMARY KEY (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256, occurrence_id)
);

CREATE TABLE content.hosted_publication_retention_adoption_cursor (
    singleton boolean DEFAULT true NOT NULL,
    after_route integer,
    after_catalogue_id uuid,
    after_stage_id uuid,
    complete boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT hosted_publication_retention_adoption_curso_updated_at_not_null NOT NULL,
    CONSTRAINT hosted_publication_retention_adoption_cursor_check CHECK ((((after_route IS NULL) AND (after_catalogue_id IS NULL) AND (after_stage_id IS NULL)) OR ((after_route BETWEEN 0 AND 65535) AND (after_catalogue_id IS NOT NULL) AND (after_stage_id IS NOT NULL) AND (after_route = ((get_byte(uuid_send(after_catalogue_id), 10) * 256) + get_byte(uuid_send(after_catalogue_id), 11))) AND (after_route = ((get_byte(uuid_send(after_stage_id), 10) * 256) + get_byte(uuid_send(after_stage_id), 11)))))),
    CONSTRAINT hosted_publication_retention_adoption_cursor_singleton_check CHECK (singleton),
    CONSTRAINT hosted_publication_retention_adoption_cursor_updated_at_check CHECK (isfinite(updated_at)),
    CONSTRAINT hosted_publication_retention_adoption_cursor_pkey PRIMARY KEY (singleton)
);

CREATE TABLE content.hosted_publication_retention_cursor (
    singleton boolean DEFAULT true NOT NULL,
    after_available_at timestamp with time zone,
    after_route integer,
    after_catalogue_id uuid,
    after_stage_id uuid,
    last_pass_id text,
    last_pass_result jsonb,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_retention_cursor_check CHECK ((((after_available_at IS NULL) AND (after_route IS NULL) AND (after_catalogue_id IS NULL) AND (after_stage_id IS NULL)) OR ((after_available_at IS NOT NULL) AND (after_route BETWEEN 0 AND 65535) AND (after_catalogue_id IS NOT NULL) AND (after_stage_id IS NOT NULL) AND (after_route = ((get_byte(uuid_send(after_catalogue_id), 10) * 256) + get_byte(uuid_send(after_catalogue_id), 11))) AND (after_route = ((get_byte(uuid_send(after_stage_id), 10) * 256) + get_byte(uuid_send(after_stage_id), 11)))))),
    CONSTRAINT hosted_publication_retention_cursor_check1 CHECK (((last_pass_id IS NULL) = (last_pass_result IS NULL))),
    CONSTRAINT hosted_publication_retention_cursor_last_pass_result_check CHECK (((last_pass_result IS NULL) OR (jsonb_typeof(last_pass_result) = 'object'::text))),
    CONSTRAINT hosted_publication_retention_cursor_singleton_check CHECK (singleton),
    CONSTRAINT hosted_publication_retention_cursor_updated_at_check CHECK (isfinite(updated_at)),
    CONSTRAINT hosted_publication_retention_cursor_pkey PRIMARY KEY (singleton)
);

CREATE TABLE content.hosted_publication_retention_issue (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    source_revision_id uuid NOT NULL,
    candidate_generation_id uuid,
    state text NOT NULL,
    observed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_retention_issue_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_retention_issue_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_retention_issue_check2 CHECK ((route = ((get_byte(uuid_send(source_revision_id), 10) * 256) + get_byte(uuid_send(source_revision_id), 11)))),
    CONSTRAINT hosted_publication_retention_issue_check3 CHECK (((candidate_generation_id IS NULL) OR (route = ((get_byte(uuid_send(candidate_generation_id), 10) * 256) + get_byte(uuid_send(candidate_generation_id), 11))))),
    CONSTRAINT hosted_publication_retention_issue_observed_at_check CHECK (isfinite(observed_at)),
    CONSTRAINT hosted_publication_retention_issue_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_publication_retention_issue_pkey PRIMARY KEY (route, catalogue_id, stage_id)
);

CREATE TABLE content.hosted_publication_retention_pending (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    available_at timestamp with time zone NOT NULL,
    CONSTRAINT hosted_publication_retention_pending_available_at_check CHECK (isfinite(available_at)),
    CONSTRAINT hosted_publication_retention_pending_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_retention_pending_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_retention_pending_pkey PRIMARY KEY (route, catalogue_id, stage_id)
);

CREATE TABLE content.hosted_publication_staging (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    initiator_account_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    source_revision_id uuid NOT NULL,
    expected_head_revision_id uuid NOT NULL,
    expected_publication_id uuid,
    mode text NOT NULL,
    status text NOT NULL,
    input_version bigint DEFAULT 0 NOT NULL,
    input_count bigint DEFAULT 0 NOT NULL,
    input_frozen_version bigint,
    input_frontier bigint DEFAULT '-1'::integer NOT NULL,
    settled_input_count bigint DEFAULT 0 NOT NULL,
    candidate_count bigint DEFAULT 0 NOT NULL,
    duplicate_input_count bigint DEFAULT 0 NOT NULL,
    unknown_input_count bigint DEFAULT 0 NOT NULL,
    target_observation_count bigint DEFAULT 0 NOT NULL,
    source_frontier bigint DEFAULT '-1'::integer NOT NULL,
    source_exhausted boolean DEFAULT false NOT NULL,
    closure_frontier bigint DEFAULT '-1'::integer NOT NULL,
    closure_checked_count bigint DEFAULT 0 NOT NULL,
    closure_missing_count bigint DEFAULT 0 NOT NULL,
    failure text,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    sealed_at timestamp with time zone,
    source_ordered_generation_id uuid NOT NULL,
    source_ordered_sequence bigint NOT NULL,
    language_occurrence_count bigint DEFAULT 0 NOT NULL,
    CONSTRAINT hosted_publication_staging_candidate_count_check CHECK ((candidate_count >= 0)),
    CONSTRAINT hosted_publication_staging_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_staging_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_staging_check2 CHECK ((expected_head_revision_id = source_revision_id)),
    CONSTRAINT hosted_publication_staging_check3 CHECK (((expected_publication_id IS NULL) OR (route = ((get_byte(uuid_send(expected_publication_id), 10) * 256) + get_byte(uuid_send(expected_publication_id), 11))))),
    CONSTRAINT hosted_publication_staging_check5 CHECK (((input_frozen_version IS NULL) OR (input_frozen_version <= input_version))),
    CONSTRAINT hosted_publication_staging_check6 CHECK ((settled_input_count <= input_count)),
    CONSTRAINT hosted_publication_staging_check7 CHECK (((duplicate_input_count + unknown_input_count) <= settled_input_count)),
    CONSTRAINT hosted_publication_staging_check8 CHECK ((((mode = 'whole'::text) AND (input_count = 0) AND (input_version = 0) AND (input_frozen_version IS NULL)) OR (mode = 'selection'::text))),
    CONSTRAINT hosted_publication_staging_closure_checked_count_check CHECK ((closure_checked_count >= 0)),
    CONSTRAINT hosted_publication_staging_closure_frontier_check CHECK ((closure_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_closure_missing_count_check CHECK ((closure_missing_count >= 0)),
    CONSTRAINT hosted_publication_staging_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_duplicate_input_count_check CHECK ((duplicate_input_count >= 0)),
    CONSTRAINT hosted_publication_staging_expires_at_check CHECK (isfinite(expires_at)),
    CONSTRAINT hosted_publication_staging_input_count_check CHECK ((input_count >= 0)),
    CONSTRAINT hosted_publication_staging_input_frontier_check CHECK ((input_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_input_version_check CHECK ((input_version >= 0)),
    CONSTRAINT hosted_publication_staging_language_occurrence_count_check CHECK ((language_occurrence_count >= 0)),
    CONSTRAINT hosted_publication_staging_mode_check CHECK ((mode = ANY (ARRAY['whole'::text, 'selection'::text]))),
    CONSTRAINT hosted_publication_staging_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_publication_staging_sealed_at_check CHECK (((sealed_at IS NULL) OR isfinite(sealed_at))),
    CONSTRAINT hosted_publication_staging_settled_input_count_check CHECK ((settled_input_count >= 0)),
    CONSTRAINT hosted_publication_staging_source_frontier_check CHECK ((source_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_status_check CHECK ((status = ANY (ARRAY['collecting'::text, 'building'::text, 'closing'::text, 'ready'::text, 'sealed'::text, 'cancelled'::text, 'expired'::text, 'failed'::text]))),
    CONSTRAINT hosted_publication_staging_target_observation_count_check CHECK ((target_observation_count >= 0)),
    CONSTRAINT hosted_publication_staging_unknown_input_count_check CHECK ((unknown_input_count >= 0)),
    CONSTRAINT hosted_publication_staging_pkey PRIMARY KEY (route, catalogue_id, stage_id)
);

CREATE TABLE content.hosted_publication_staging_batch (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    input_version bigint NOT NULL,
    first_input_position bigint NOT NULL,
    item_count integer NOT NULL,
    payload_sha256 bytea NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_staging_batch_check CHECK ((route = ((get_byte(uuid_send(batch_id), 10) * 256) + get_byte(uuid_send(batch_id), 11)))),
    CONSTRAINT hosted_publication_staging_batch_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_batch_first_input_position_check CHECK ((first_input_position >= 0)),
    CONSTRAINT hosted_publication_staging_batch_input_version_check CHECK ((input_version > 0)),
    CONSTRAINT hosted_publication_staging_batch_item_count_check CHECK ((item_count BETWEEN 1 AND 1024)),
    CONSTRAINT hosted_publication_staging_batch_payload_sha256_check CHECK ((octet_length(payload_sha256) = 32)),
    CONSTRAINT hosted_publication_staging_ba_route_catalogue_id_stage_id_i_key UNIQUE (route, catalogue_id, stage_id, input_version),
    CONSTRAINT hosted_publication_staging_batch_pkey PRIMARY KEY (route, catalogue_id, stage_id, batch_id)
);

CREATE TABLE content.hosted_publication_staging_candidate (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    source_order bigint NOT NULL,
    occurrence_id uuid NOT NULL,
    parent_id uuid,
    "position" bigint NOT NULL,
    kind text NOT NULL,
    source_key text COLLATE pg_catalog."C",
    document_id uuid,
    target_revision_id uuid,
    body_sha256 bytea,
    body_languages jsonb,
    CONSTRAINT hosted_publication_staging_candidate_check CHECK ((route = ((get_byte(uuid_send(occurrence_id), 10) * 256) + get_byte(uuid_send(occurrence_id), 11)))),
    CONSTRAINT hosted_publication_staging_candidate_check1 CHECK (((parent_id IS NULL) OR (route = ((get_byte(uuid_send(parent_id), 10) * 256) + get_byte(uuid_send(parent_id), 11))))),
    CONSTRAINT hosted_publication_staging_candidate_check2 CHECK ((((kind = 'part'::text) AND (source_key IS NULL) AND (document_id IS NULL) AND (target_revision_id IS NULL) AND (body_sha256 IS NULL)) OR ((kind = 'chapter'::text) AND (source_key IS NOT NULL) AND (document_id IS NOT NULL) AND (target_revision_id IS NOT NULL) AND (body_sha256 IS NOT NULL) AND (octet_length(body_sha256) = 32)))),
    CONSTRAINT hosted_publication_staging_candidate_kind_check CHECK ((kind = ANY (ARRAY['part'::text, 'chapter'::text]))),
    CONSTRAINT hosted_publication_staging_candidate_position_check CHECK (("position" >= 0)),
    CONSTRAINT hosted_publication_staging_candidate_source_order_check CHECK ((source_order >= 0)),
    CONSTRAINT hosted_publication_staging_ca_route_catalogue_id_stage_id_o_key UNIQUE (route, catalogue_id, stage_id, occurrence_id),
    CONSTRAINT hosted_publication_staging_candidate_pkey PRIMARY KEY (route, catalogue_id, stage_id, source_order)
);

CREATE TABLE content.hosted_publication_staging_cleanup (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    terminal_status text NOT NULL,
    phase text DEFAULT 'candidate'::text NOT NULL,
    candidate_frontier bigint DEFAULT '-1'::integer NOT NULL,
    input_frontier bigint DEFAULT '-1'::integer NOT NULL,
    target_source_key text COLLATE pg_catalog."C",
    target_document_id uuid,
    target_revision_id uuid,
    target_sha256 bytea,
    deleted_row_count bigint DEFAULT 0 NOT NULL,
    cleanup_active boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT hosted_publication_staging_cleanup_candidate_frontier_check CHECK ((candidate_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_cleanup_check CHECK ((((target_source_key IS NULL) AND (target_document_id IS NULL) AND (target_revision_id IS NULL) AND (target_sha256 IS NULL)) OR ((target_source_key IS NOT NULL) AND (target_document_id IS NOT NULL) AND (target_revision_id IS NOT NULL) AND (target_sha256 IS NOT NULL) AND (octet_length(target_sha256) = 32) AND content.valid_hosted_stage_target(catalogue_id, target_source_key, target_document_id, target_revision_id)))),
    CONSTRAINT hosted_publication_staging_cleanup_check1 CHECK (((phase = 'done'::text) = (completed_at IS NOT NULL))),
    CONSTRAINT hosted_publication_staging_cleanup_check2 CHECK (((NOT cleanup_active) OR (phase <> 'done'::text))),
    CONSTRAINT hosted_publication_staging_cleanup_check3 CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_staging_cleanup_check4 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_staging_cleanup_completed_at_check CHECK (((completed_at IS NULL) OR isfinite(completed_at))),
    CONSTRAINT hosted_publication_staging_cleanup_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_cleanup_deleted_row_count_check CHECK ((deleted_row_count >= 0)),
    CONSTRAINT hosted_publication_staging_cleanup_input_frontier_check CHECK ((input_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_cleanup_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_publication_staging_cleanup_phase_check CHECK ((phase = ANY (ARRAY['candidate'::text, 'input'::text, 'target'::text, 'done'::text]))),
    CONSTRAINT hosted_publication_staging_cleanup_terminal_status_check CHECK ((terminal_status = ANY (ARRAY['cancelled'::text, 'expired'::text, 'failed'::text]))),
    CONSTRAINT hosted_publication_staging_cleanup_pkey PRIMARY KEY (route, catalogue_id, stage_id)
);

CREATE TABLE content.hosted_publication_staging_cleanup_step (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    step_id uuid NOT NULL,
    phase text NOT NULL,
    candidate_frontier bigint CONSTRAINT hosted_publication_staging_cleanup__candidate_frontier_not_null NOT NULL,
    input_frontier bigint NOT NULL,
    target_source_key text COLLATE pg_catalog."C",
    target_document_id uuid,
    target_revision_id uuid,
    target_sha256 bytea,
    deleted_row_count bigint CONSTRAINT hosted_publication_staging_cleanup_s_deleted_row_count_not_null NOT NULL,
    deleted_rows integer NOT NULL,
    completed boolean NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_staging_cleanup_ste_candidate_frontier_check CHECK ((candidate_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_cleanup_step_check CHECK ((((target_source_key IS NULL) AND (target_document_id IS NULL) AND (target_revision_id IS NULL) AND (target_sha256 IS NULL)) OR ((target_source_key IS NOT NULL) AND (target_document_id IS NOT NULL) AND (target_revision_id IS NOT NULL) AND (target_sha256 IS NOT NULL) AND (octet_length(target_sha256) = 32) AND content.valid_hosted_stage_target(catalogue_id, target_source_key, target_document_id, target_revision_id)))),
    CONSTRAINT hosted_publication_staging_cleanup_step_check1 CHECK ((completed = (phase = 'done'::text))),
    CONSTRAINT hosted_publication_staging_cleanup_step_check2 CHECK ((route = ((get_byte(uuid_send(step_id), 10) * 256) + get_byte(uuid_send(step_id), 11)))),
    CONSTRAINT hosted_publication_staging_cleanup_step_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_cleanup_step_deleted_row_count_check CHECK ((deleted_row_count >= 0)),
    CONSTRAINT hosted_publication_staging_cleanup_step_deleted_rows_check CHECK ((deleted_rows BETWEEN 0 AND 100)),
    CONSTRAINT hosted_publication_staging_cleanup_step_input_frontier_check CHECK ((input_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_cleanup_step_phase_check CHECK ((phase = ANY (ARRAY['candidate'::text, 'input'::text, 'target'::text, 'done'::text]))),
    CONSTRAINT hosted_publication_staging_cleanup_step_pkey PRIMARY KEY (route, catalogue_id, stage_id, step_id)
);

CREATE TABLE content.hosted_publication_staging_input (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    input_position bigint NOT NULL,
    occurrence_id uuid NOT NULL,
    settlement text DEFAULT 'pending'::text NOT NULL,
    source_order bigint,
    CONSTRAINT hosted_publication_staging_input_check CHECK ((route = ((get_byte(uuid_send(occurrence_id), 10) * 256) + get_byte(uuid_send(occurrence_id), 11)))),
    CONSTRAINT hosted_publication_staging_input_check1 CHECK (((settlement = 'selected'::text) = (source_order IS NOT NULL))),
    CONSTRAINT hosted_publication_staging_input_input_position_check CHECK ((input_position >= 0)),
    CONSTRAINT hosted_publication_staging_input_settlement_check CHECK ((settlement = ANY (ARRAY['pending'::text, 'selected'::text, 'duplicate'::text, 'unknown'::text]))),
    CONSTRAINT hosted_publication_staging_input_pkey PRIMARY KEY (route, catalogue_id, stage_id, input_position)
);

CREATE TABLE content.hosted_publication_staging_seal (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    input_version bigint NOT NULL,
    candidate_count bigint NOT NULL,
    sealed_at timestamp with time zone NOT NULL,
    CONSTRAINT hosted_publication_staging_seal_candidate_count_check CHECK ((candidate_count >= 0)),
    CONSTRAINT hosted_publication_staging_seal_input_version_check CHECK ((input_version >= 0)),
    CONSTRAINT hosted_publication_staging_seal_sealed_at_check CHECK (isfinite(sealed_at)),
    CONSTRAINT hosted_publication_staging_seal_pkey PRIMARY KEY (route, catalogue_id, stage_id)
);

CREATE TABLE content.hosted_publication_staging_step (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    step_id uuid NOT NULL,
    phase text NOT NULL,
    from_frontier bigint NOT NULL,
    to_frontier bigint NOT NULL,
    processed integer NOT NULL,
    result_state text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    result_preparation jsonb,
    result_checkpoint jsonb NOT NULL,
    CONSTRAINT hosted_publication_staging_step_check CHECK ((route = ((get_byte(uuid_send(step_id), 10) * 256) + get_byte(uuid_send(step_id), 11)))),
    CONSTRAINT hosted_publication_staging_step_checkpoint_check CHECK ((COALESCE(((jsonb_typeof(result_checkpoint) = 'object'::text) AND (octet_length((result_checkpoint)::text) <= 8192) AND (jsonb_typeof((result_checkpoint -> 'locator'::text)) = 'object'::text) AND (((result_checkpoint -> 'locator'::text) ->> 'catalogueId'::text) = (catalogue_id)::text) AND (((result_checkpoint -> 'locator'::text) ->> 'stageId'::text) = (stage_id)::text) AND ((result_checkpoint ->> 'mode'::text) = ANY (ARRAY['whole'::text, 'selection'::text])) AND ((result_checkpoint ->> 'state'::text) = ANY (ARRAY['collecting'::text, 'building'::text, 'closing'::text, 'ready'::text, 'sealed'::text, 'cancelled'::text, 'expired'::text, 'failed'::text])) AND (((result_state = 'failed'::text) AND ((result_checkpoint ->> 'state'::text) = 'failed'::text)) OR ((result_state = 'ready'::text) AND ((result_checkpoint ->> 'state'::text) = 'ready'::text)) OR ((result_state = 'more'::text) AND ((result_checkpoint ->> 'state'::text) <> ALL (ARRAY['failed'::text, 'ready'::text]))))), false))),
    CONSTRAINT hosted_publication_staging_step_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_step_phase_check CHECK ((phase = ANY (ARRAY['whole'::text, 'selection'::text, 'closure'::text, 'candidate_begin'::text, 'candidate_page'::text, 'exhausted'::text, 'terminal'::text, 'language_targets'::text]))),
    CONSTRAINT hosted_publication_staging_step_preparation_check CHECK (((result_preparation IS NULL) OR ((jsonb_typeof(result_preparation) = 'object'::text) AND (octet_length((result_preparation)::text) <= 8192) AND ((result_preparation ->> 'catalogueId'::text) = (catalogue_id)::text) AND ((result_preparation ->> 'stageId'::text) = (stage_id)::text)))),
    CONSTRAINT hosted_publication_staging_step_processed_check CHECK ((processed BETWEEN 0 AND 20)),
    CONSTRAINT hosted_publication_staging_step_result_state_check CHECK ((result_state = ANY (ARRAY['more'::text, 'ready'::text, 'failed'::text]))),
    CONSTRAINT hosted_publication_staging_step_pkey PRIMARY KEY (route, catalogue_id, stage_id, step_id)
);

CREATE TABLE content.hosted_publication_staging_target (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    source_key text NOT NULL COLLATE pg_catalog."C",
    document_id uuid NOT NULL,
    target_revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    author_account_id uuid NOT NULL,
    licence text NOT NULL,
    observed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_staging_target_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT hosted_publication_staging_target_check CHECK (content.valid_hosted_stage_target(catalogue_id, source_key, document_id, target_revision_id)),
    CONSTRAINT hosted_publication_staging_target_observed_at_check CHECK (isfinite(observed_at)),
    CONSTRAINT hosted_publication_staging_target_pkey PRIMARY KEY (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256)
);

CREATE TABLE content.hosted_serial_start (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    set_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    publication_id uuid,
    CONSTRAINT hosted_serial_start_pkey PRIMARY KEY (route, catalogue_id, language, set_id)
);

CREATE TABLE content.hosted_sibling_root_version (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    parent_id uuid,
    parent_is_null boolean NOT NULL,
    parent_key uuid NOT NULL,
    sequence bigint NOT NULL,
    root_node_id uuid,
    CONSTRAINT hosted_sibling_root_version_check CHECK (((parent_is_null AND (parent_id IS NULL) AND (parent_key = '00000000-0000-0000-0000-000000000000'::uuid)) OR ((NOT parent_is_null) AND (parent_id IS NOT NULL) AND (parent_key = parent_id)))),
    CONSTRAINT hosted_sibling_root_version_check1 CHECK ((((parent_id IS NULL) OR (route = ((get_byte(uuid_send(parent_id), 10) * 256) + get_byte(uuid_send(parent_id), 11)))) AND ((root_node_id IS NULL) OR (route = ((get_byte(uuid_send(root_node_id), 10) * 256) + get_byte(uuid_send(root_node_id), 11)))))),
    CONSTRAINT hosted_sibling_root_version_sequence_check CHECK ((sequence >= 0)),
    CONSTRAINT hosted_sibling_root_version_pkey PRIMARY KEY (route, catalogue_id, generation_id, parent_is_null, parent_key, sequence)
);

CREATE TABLE content.hosted_structure_revision (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    kind text NOT NULL,
    source_revision_id uuid,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT hosted_structure_revision_check CHECK (((kind = 'structure'::text) = (source_revision_id IS NULL))),
    CONSTRAINT hosted_structure_revision_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT hosted_structure_revision_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_structure_revision_kind_check CHECK ((kind = ANY (ARRAY['structure'::text, 'publication'::text]))),
    CONSTRAINT hosted_structure_revision_identity_kind_key UNIQUE (route, catalogue_id, revision_id, kind),
    CONSTRAINT hosted_structure_revision_pkey PRIMARY KEY (route, catalogue_id, revision_id)
);

CREATE TABLE content.hosted_tree_generation (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    generation_kind text NOT NULL,
    head_sequence bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    retirement_claimed boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_tree_generation_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_tree_generation_check1 CHECK ((route = ((get_byte(uuid_send(generation_id), 10) * 256) + get_byte(uuid_send(generation_id), 11)))),
    CONSTRAINT hosted_tree_generation_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_tree_generation_generation_kind_check CHECK ((generation_kind = ANY (ARRAY['draft'::text, 'candidate'::text]))),
    CONSTRAINT hosted_tree_generation_head_sequence_check CHECK ((head_sequence >= 0)),
    CONSTRAINT hosted_tree_generation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT hosted_tree_generation_identity_kind_key UNIQUE (route, catalogue_id, generation_id, generation_kind),
    CONSTRAINT hosted_tree_generation_pkey PRIMARY KEY (route, catalogue_id, generation_id)
);

CREATE TABLE content.hosted_tree_snapshot_version (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    sequence bigint NOT NULL,
    preorder_root_id uuid,
    chapter_root_id uuid,
    placement_count bigint NOT NULL,
    chapter_count bigint NOT NULL,
    CONSTRAINT hosted_tree_snapshot_version_check CHECK ((chapter_count BETWEEN 0 AND placement_count)),
    CONSTRAINT hosted_tree_snapshot_version_check1 CHECK (((preorder_root_id IS NULL) OR (route = ((get_byte(uuid_send(preorder_root_id), 10) * 256) + get_byte(uuid_send(preorder_root_id), 11))))),
    CONSTRAINT hosted_tree_snapshot_version_check2 CHECK (((chapter_root_id IS NULL) OR (route = ((get_byte(uuid_send(chapter_root_id), 10) * 256) + get_byte(uuid_send(chapter_root_id), 11))))),
    CONSTRAINT hosted_tree_snapshot_version_placement_count_check CHECK ((placement_count >= 0)),
    CONSTRAINT hosted_tree_snapshot_version_sequence_check CHECK ((sequence >= 0)),
    CONSTRAINT hosted_tree_snapshot_version_pkey PRIMARY KEY (route, catalogue_id, generation_id, sequence)
);

CREATE TABLE content.hosted_version_candidate_cleanup (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    terminal_status text DEFAULT 'expired'::text NOT NULL,
    phase text DEFAULT 'nodes'::text NOT NULL,
    cursor jsonb DEFAULT 'null'::jsonb NOT NULL,
    deleted_row_count bigint DEFAULT 0 NOT NULL,
    cleanup_active boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT hosted_version_candidate_cleanup_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_version_candidate_cleanup_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_version_candidate_cleanup_check2 CHECK ((route = ((get_byte(uuid_send(generation_id), 10) * 256) + get_byte(uuid_send(generation_id), 11)))),
    CONSTRAINT hosted_version_candidate_cleanup_check3 CHECK (((phase = 'done'::text) = (completed_at IS NOT NULL))),
    CONSTRAINT hosted_version_candidate_cleanup_check4 CHECK (((NOT cleanup_active) OR (completed_at IS NULL))),
    CONSTRAINT hosted_version_candidate_cleanup_completed_at_check CHECK (((completed_at IS NULL) OR isfinite(completed_at))),
    CONSTRAINT hosted_version_candidate_cleanup_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_version_candidate_cleanup_cursor_check CHECK ((jsonb_typeof(cursor) = ANY (ARRAY['object'::text, 'null'::text]))),
    CONSTRAINT hosted_version_candidate_cleanup_deleted_row_count_check CHECK ((deleted_row_count >= 0)),
    CONSTRAINT hosted_version_candidate_cleanup_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_version_candidate_cleanup_phase_check CHECK ((phase = ANY (ARRAY['nodes'::text, 'occurrences'::text, 'sibling_roots'::text, 'snapshots'::text, 'generation'::text, 'done'::text]))),
    CONSTRAINT hosted_version_candidate_cleanup_terminal_status_check CHECK ((terminal_status = ANY (ARRAY['expired'::text, 'cancelled'::text]))),
    CONSTRAINT hosted_version_candidate_clea_route_catalogue_id_generation_key UNIQUE (route, catalogue_id, generation_id),
    CONSTRAINT hosted_version_candidate_cleanup_pkey PRIMARY KEY (route, catalogue_id, stage_id)
);

CREATE TABLE content.hosted_version_candidate_cleanup_step (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    step_id uuid NOT NULL,
    phase text NOT NULL,
    cursor jsonb NOT NULL,
    deleted_row_count bigint CONSTRAINT hosted_version_candidate_cleanup_ste_deleted_row_count_not_null NOT NULL,
    deleted_rows integer NOT NULL,
    completed boolean NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_version_candidate_cleanup_step_check CHECK ((route = ((get_byte(uuid_send(step_id), 10) * 256) + get_byte(uuid_send(step_id), 11)))),
    CONSTRAINT hosted_version_candidate_cleanup_step_check1 CHECK (((phase = 'done'::text) = completed)),
    CONSTRAINT hosted_version_candidate_cleanup_step_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_version_candidate_cleanup_step_cursor_check CHECK ((jsonb_typeof(cursor) = ANY (ARRAY['object'::text, 'null'::text]))),
    CONSTRAINT hosted_version_candidate_cleanup_step_deleted_row_count_check CHECK ((deleted_row_count >= 0)),
    CONSTRAINT hosted_version_candidate_cleanup_step_deleted_rows_check CHECK ((deleted_rows BETWEEN 0 AND 100)),
    CONSTRAINT hosted_version_candidate_cleanup_step_phase_check CHECK ((phase = ANY (ARRAY['nodes'::text, 'occurrences'::text, 'sibling_roots'::text, 'snapshots'::text, 'generation'::text, 'done'::text]))),
    CONSTRAINT hosted_version_candidate_cleanup_step_pkey PRIMARY KEY (route, catalogue_id, stage_id, step_id)
);

CREATE TABLE content.hosted_version_release_candidate (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    generation_id uuid,
    initiator_account_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    source_revision_id uuid NOT NULL,
    expected_head_revision_id uuid CONSTRAINT hosted_version_release_candi_expected_head_revision_id_not_null NOT NULL,
    expected_publication_id uuid,
    mode text NOT NULL,
    input_version bigint NOT NULL,
    source_candidate_count bigint CONSTRAINT hosted_version_release_candidat_source_candidate_count_not_null NOT NULL,
    source_sealed_at timestamp with time zone NOT NULL,
    after_source_order bigint DEFAULT '-1'::integer NOT NULL,
    placement_count bigint DEFAULT 0 NOT NULL,
    chapter_count bigint DEFAULT 0 NOT NULL,
    root_next_position bigint DEFAULT 0 NOT NULL,
    root_sibling_root_id uuid,
    preorder_root_id uuid,
    chapter_root_id uuid,
    active_path jsonb DEFAULT '[]'::jsonb NOT NULL,
    generation_sequence bigint DEFAULT 0 NOT NULL,
    coverage_complete boolean DEFAULT false NOT NULL,
    status text DEFAULT 'building'::text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    sealed_at timestamp with time zone,
    CONSTRAINT hosted_version_release_candidate_active_path_check CHECK (((jsonb_typeof(active_path) = 'array'::text) AND (jsonb_array_length(active_path) <= 16))),
    CONSTRAINT hosted_version_release_candidate_after_source_order_check CHECK ((after_source_order BETWEEN '-1'::integer AND '9007199254740990'::bigint)),
    CONSTRAINT hosted_version_release_candidate_check CHECK ((chapter_count BETWEEN 0 AND placement_count)),
    CONSTRAINT hosted_version_release_candidate_check1 CHECK (((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11))) AND (route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11))) AND ((generation_id IS NULL) OR (route = ((get_byte(uuid_send(generation_id), 10) * 256) + get_byte(uuid_send(generation_id), 11)))) AND (route = ((get_byte(uuid_send(source_revision_id), 10) * 256) + get_byte(uuid_send(source_revision_id), 11))) AND (route = ((get_byte(uuid_send(expected_head_revision_id), 10) * 256) + get_byte(uuid_send(expected_head_revision_id), 11))) AND ((expected_publication_id IS NULL) OR (route = ((get_byte(uuid_send(expected_publication_id), 10) * 256) + get_byte(uuid_send(expected_publication_id), 11)))))),
    CONSTRAINT hosted_version_release_candidate_check2 CHECK ((expected_head_revision_id = source_revision_id)),
    CONSTRAINT hosted_version_release_candidate_check4 CHECK (((NOT coverage_complete) OR (placement_count = source_candidate_count))),
    CONSTRAINT hosted_version_release_candidate_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_version_release_candidate_generation_sequence_check CHECK ((generation_sequence >= 0)),
    CONSTRAINT hosted_version_release_candidate_input_version_check CHECK ((input_version >= 0)),
    CONSTRAINT hosted_version_release_candidate_mode_check CHECK ((mode = ANY (ARRAY['whole'::text, 'selection'::text]))),
    CONSTRAINT hosted_version_release_candidate_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_version_release_candidate_placement_count_check CHECK ((placement_count BETWEEN 0 AND '9007199254740991'::bigint)),
    CONSTRAINT hosted_version_release_candidate_root_next_position_check CHECK ((root_next_position BETWEEN 0 AND '9007199254740991'::bigint)),
    CONSTRAINT hosted_version_release_candidate_sealed_at_check CHECK (((sealed_at IS NULL) OR isfinite(sealed_at))),
    CONSTRAINT hosted_version_release_candidate_source_candidate_count_check CHECK ((source_candidate_count BETWEEN 0 AND '9007199254740991'::bigint)),
    CONSTRAINT hosted_version_release_candidate_source_sealed_at_check CHECK (isfinite(source_sealed_at)),
    CONSTRAINT hosted_version_release_candidate_status_check CHECK ((((status = 'building'::text) AND (sealed_at IS NULL) AND (generation_id IS NOT NULL)) OR ((status = 'sealed'::text) AND (sealed_at IS NOT NULL) AND coverage_complete AND (generation_id IS NOT NULL)) OR ((status = 'retiring'::text) AND (generation_id IS NULL) AND ((sealed_at IS NULL) OR ((sealed_at IS NOT NULL) AND coverage_complete))) OR ((status = 'reclaimed'::text) AND (generation_id IS NULL) AND ((sealed_at IS NULL) OR ((sealed_at IS NOT NULL) AND coverage_complete))))),
    CONSTRAINT hosted_version_release_candidate_updated_at_check CHECK (isfinite(updated_at)),
    CONSTRAINT hosted_version_release_candid_route_catalogue_id_generation_key UNIQUE (route, catalogue_id, generation_id),
    CONSTRAINT hosted_version_release_candidate_pkey PRIMARY KEY (route, catalogue_id, stage_id)
);

CREATE TABLE content.hosted_version_release_candidate_page (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    from_source_order bigint CONSTRAINT hosted_version_release_candidate_pag_from_source_order_not_null NOT NULL,
    to_source_order bigint NOT NULL,
    processed integer NOT NULL,
    to_generation_sequence bigint CONSTRAINT hosted_version_release_candidat_to_generation_sequence_not_null NOT NULL,
    to_placement_count bigint CONSTRAINT hosted_version_release_candidate_pa_to_placement_count_not_null NOT NULL,
    to_root_count bigint NOT NULL,
    to_chapter_count bigint NOT NULL,
    coverage_complete boolean CONSTRAINT hosted_version_release_candidate_pag_coverage_complete_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_version_release_candidate_p_to_generation_sequence_check CHECK ((to_generation_sequence >= 0)),
    CONSTRAINT hosted_version_release_candidate_page_check CHECK ((to_chapter_count BETWEEN 0 AND to_placement_count)),
    CONSTRAINT hosted_version_release_candidate_page_check1 CHECK ((((processed = 0) AND (to_source_order = from_source_order)) OR ((processed > 0) AND (to_source_order > from_source_order)))),
    CONSTRAINT hosted_version_release_candidate_page_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_version_release_candidate_page_from_source_order_check CHECK ((from_source_order BETWEEN '-1'::integer AND '9007199254740990'::bigint)),
    CONSTRAINT hosted_version_release_candidate_page_processed_check CHECK ((processed BETWEEN 0 AND 20)),
    CONSTRAINT hosted_version_release_candidate_page_to_placement_count_check CHECK ((to_placement_count BETWEEN 0 AND '9007199254740991'::bigint)),
    CONSTRAINT hosted_version_release_candidate_page_to_root_count_check CHECK ((to_root_count BETWEEN 0 AND '9007199254740991'::bigint)),
    CONSTRAINT hosted_version_release_candidate_page_to_source_order_check CHECK ((to_source_order BETWEEN '-1'::integer AND '9007199254740990'::bigint)),
    CONSTRAINT hosted_version_release_candidate_page_pkey PRIMARY KEY (route, catalogue_id, stage_id, from_source_order)
);

CREATE TABLE content.hosted_version_revision (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    revision_kind text NOT NULL,
    generation_id uuid NOT NULL,
    generation_kind text NOT NULL,
    sequence bigint NOT NULL,
    CONSTRAINT hosted_version_revision_check CHECK ((((revision_kind = 'structure'::text) AND (generation_kind = 'draft'::text)) OR ((revision_kind = 'publication'::text) AND (generation_kind = 'candidate'::text)))),
    CONSTRAINT hosted_version_revision_check1 CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_version_revision_check2 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT hosted_version_revision_check3 CHECK ((route = ((get_byte(uuid_send(generation_id), 10) * 256) + get_byte(uuid_send(generation_id), 11)))),
    CONSTRAINT hosted_version_revision_generation_kind_check CHECK ((generation_kind = ANY (ARRAY['draft'::text, 'candidate'::text]))),
    CONSTRAINT hosted_version_revision_revision_kind_check CHECK ((revision_kind = ANY (ARRAY['structure'::text, 'publication'::text]))),
    CONSTRAINT hosted_version_revision_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT hosted_version_revision_sequence_check CHECK ((sequence >= 0)),
    CONSTRAINT hosted_version_revision_exact_source_key UNIQUE (route, catalogue_id, revision_id, generation_id, sequence),
    CONSTRAINT hosted_version_revision_pkey PRIMARY KEY (route, catalogue_id, revision_id),
    CONSTRAINT hosted_version_revision_route_catalogue_id_generation_id_se_key UNIQUE (route, catalogue_id, generation_id, sequence)
);

CREATE TABLE content.imported_field (
    route integer NOT NULL,
    id uuid NOT NULL,
    subject uuid NOT NULL,
    candidate uuid NOT NULL,
    revision bigint NOT NULL,
    body bytea,
    body_sha256 bytea NOT NULL,
    source jsonb NOT NULL,
    rights jsonb NOT NULL,
    language text NOT NULL,
    availability text NOT NULL,
    recorded_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    recorded_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    CONSTRAINT imported_field_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT imported_field_body_digest CHECK ((body_sha256 = sha256(body))),
    CONSTRAINT imported_field_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT imported_field_body_size CHECK ((octet_length(body) <= 2097152)),
    CONSTRAINT imported_field_check CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT imported_field_check1 CHECK ((route = ((get_byte(uuid_send(subject), 10) * 256) + get_byte(uuid_send(subject), 11)))),
    CONSTRAINT imported_field_check2 CHECK ((route = ((get_byte(uuid_send(candidate), 10) * 256) + get_byte(uuid_send(candidate), 11)))),
    CONSTRAINT imported_field_check3 CHECK ((((availability = 'available'::text) AND (body IS NOT NULL)) OR ((availability = 'erased'::text) AND (body IS NULL)))),
    CONSTRAINT imported_field_language_check CHECK ((length(language) BETWEEN 1 AND 128)),
    CONSTRAINT imported_field_metadata_size CHECK (((octet_length(convert_to((source)::text, 'UTF8'::name)) <= 65536) AND (octet_length(convert_to((rights)::text, 'UTF8'::name)) <= 8192) AND ((char_length((rights ->> 'license'::text)) >= 1) AND (char_length((rights ->> 'license'::text)) <= 128)) AND (((rights ->> 'license'::text) ~ '^[A-Za-z0-9.+-]+$'::text) OR ((rights ->> 'license'::text) ~ '^LicenseRef-[A-Za-z0-9.-]+$'::text)) AND ((char_length((rights ->> 'attribution'::text)) >= 1) AND (char_length((rights ->> 'attribution'::text)) <= 1024)) AND (jsonb_typeof((rights -> 'obligations'::text)) = 'array'::text))),
    CONSTRAINT imported_field_revision_check CHECK ((revision BETWEEN 1 AND '9007199254740991'::bigint)),
    CONSTRAINT imported_field_rights_check CHECK ((jsonb_typeof(rights) = 'object'::text)),
    CONSTRAINT imported_field_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT imported_field_source_check CHECK ((jsonb_typeof(source) = 'object'::text)),
    CONSTRAINT imported_field_source_check1 CHECK ((NOT ((source ->> 'field_group'::text) IS DISTINCT FROM 'summary'::text))),
    CONSTRAINT imported_field_source_check2 CHECK (((source ? 'references'::text) AND (jsonb_typeof((source -> 'references'::text)) = 'array'::text) AND (jsonb_array_length((source -> 'references'::text)) <= 128))),
    CONSTRAINT imported_field_pkey PRIMARY KEY (route, id)
);
ALTER TABLE ONLY content.imported_field ALTER COLUMN body SET COMPRESSION lz4;

CREATE TABLE content.knowledge_document (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    notebook_id uuid,
    head_revision_id uuid,
    current_publication_id uuid,
    created_transaction_id uuid,
    created_at timestamp with time zone,
    lifecycle_generation bigint DEFAULT 0 NOT NULL,
    deleted_at timestamp with time zone,
    purge_started_at timestamp with time zone,
    purge_completed boolean DEFAULT false NOT NULL,
    legal_hold boolean DEFAULT false NOT NULL,
    account_erased boolean DEFAULT false NOT NULL,
    retained_public_generation bigint,
    title_key bytea,
    CONSTRAINT knowledge_document_active_identity CHECK ((account_erased OR ((title_key IS NOT NULL) AND (notebook_id IS NOT NULL) AND (head_revision_id IS NOT NULL) AND (created_transaction_id IS NOT NULL) AND (created_at IS NOT NULL)))),
    CONSTRAINT knowledge_document_check CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_document_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_document_deleted_at_check CHECK (((deleted_at IS NULL) OR isfinite(deleted_at))),
    CONSTRAINT knowledge_document_lifecycle_generation_check CHECK ((lifecycle_generation >= 0)),
    CONSTRAINT knowledge_document_purge_started_at_check CHECK (((purge_started_at IS NULL) OR isfinite(purge_started_at))),
    CONSTRAINT knowledge_document_retained_public_generation_check CHECK (((retained_public_generation IS NULL) OR (retained_public_generation >= 0))),
    CONSTRAINT knowledge_document_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_document_pkey PRIMARY KEY (route, document_id),
    CONSTRAINT knowledge_document_route_notebook_id_document_id_key UNIQUE (route, notebook_id, document_id)
);

CREATE TABLE content.knowledge_lifecycle_frontier (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    root_document_id uuid NOT NULL,
    parent_placement_id uuid NOT NULL,
    after_position numeric(38,0),
    after_placement_id uuid,
    exhausted boolean DEFAULT false NOT NULL,
    CONSTRAINT knowledge_lifecycle_frontier_check CHECK (((after_position IS NULL) = (after_placement_id IS NULL))),
    CONSTRAINT knowledge_lifecycle_frontier_pkey PRIMARY KEY (route, notebook_id, root_document_id, parent_placement_id)
);

CREATE TABLE content.knowledge_lifecycle_restore (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    root_document_id uuid NOT NULL,
    operation_id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_account_id uuid NOT NULL,
    actor_client_id text,
    actor_scopes text[],
    actor_requested_by text,
    actor_authn_epoch integer,
    root_generation bigint NOT NULL,
    restore_until timestamp with time zone NOT NULL,
    state text NOT NULL,
    processed_documents bigint DEFAULT 0 NOT NULL,
    pending_placements bigint DEFAULT 1 NOT NULL,
    page_number bigint DEFAULT 0 NOT NULL,
    started_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT knowledge_lifecycle_restore_check CHECK ((route = ((get_byte(uuid_send(notebook_id), 10) * 256) + get_byte(uuid_send(notebook_id), 11)))),
    CONSTRAINT knowledge_lifecycle_restore_check1 CHECK ((route = ((get_byte(uuid_send(root_document_id), 10) * 256) + get_byte(uuid_send(root_document_id), 11)))),
    CONSTRAINT knowledge_lifecycle_restore_check2 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT knowledge_lifecycle_restore_check3 CHECK ((((actor_client_id IS NULL) AND (actor_scopes IS NULL) AND (actor_requested_by IS NULL) AND (actor_authn_epoch IS NULL)) OR ((actor_client_id IS NOT NULL) AND (actor_scopes IS NOT NULL) AND (actor_authn_epoch IS NOT NULL)))),
    CONSTRAINT knowledge_lifecycle_restore_completed_at_check CHECK (((completed_at IS NULL) OR isfinite(completed_at))),
    CONSTRAINT knowledge_lifecycle_restore_page_number_check CHECK ((page_number >= 0)),
    CONSTRAINT knowledge_lifecycle_restore_pending_placements_check CHECK ((pending_placements >= 0)),
    CONSTRAINT knowledge_lifecycle_restore_processed_documents_check CHECK ((processed_documents >= 0)),
    CONSTRAINT knowledge_lifecycle_restore_restore_until_check CHECK (isfinite(restore_until)),
    CONSTRAINT knowledge_lifecycle_restore_root_generation_check CHECK ((root_generation >= 0)),
    CONSTRAINT knowledge_lifecycle_restore_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_lifecycle_restore_started_at_check CHECK (isfinite(started_at)),
    CONSTRAINT knowledge_lifecycle_restore_state_check CHECK ((state = ANY (ARRAY['running'::text, 'complete'::text, 'expired'::text, 'purged'::text, 'superseded'::text]))),
    CONSTRAINT knowledge_lifecycle_restore_operation_id_key UNIQUE (operation_id),
    CONSTRAINT knowledge_lifecycle_restore_pkey PRIMARY KEY (route, root_document_id),
    CONSTRAINT knowledge_lifecycle_restore_route_notebook_id_root_document_key UNIQUE (route, notebook_id, root_document_id)
);

CREATE TABLE content.knowledge_notebook (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    owner_account_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    title text NOT NULL,
    structure_revision_id uuid NOT NULL,
    created_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    structure_revision_number bigint DEFAULT 1 NOT NULL,
    account_erased boolean DEFAULT false NOT NULL,
    metadata_revision_id uuid DEFAULT gen_random_uuid() NOT NULL,
    title_revision_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT knowledge_notebook_check CHECK ((route = ((get_byte(uuid_send(notebook_id), 10) * 256) + get_byte(uuid_send(notebook_id), 11)))),
    CONSTRAINT knowledge_notebook_check1 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT knowledge_notebook_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_notebook_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_notebook_structure_revision_number_check CHECK ((structure_revision_number > 0)),
    CONSTRAINT knowledge_notebook_title_check CHECK ((char_length(title) BETWEEN 1 AND 256)),
    CONSTRAINT knowledge_notebook_pkey PRIMARY KEY (route, notebook_id)
);

CREATE TABLE content.knowledge_placement (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    placement_id uuid NOT NULL,
    document_id uuid NOT NULL,
    parent_id uuid,
    "position" numeric(38,0) NOT NULL,
    subtree_height smallint DEFAULT 0 NOT NULL,
    CONSTRAINT knowledge_placement_check CHECK ((route = ((get_byte(uuid_send(placement_id), 10) * 256) + get_byte(uuid_send(placement_id), 11)))),
    CONSTRAINT knowledge_placement_position_check CHECK (("position" >= (0)::numeric)),
    CONSTRAINT knowledge_placement_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_placement_subtree_height_check CHECK ((subtree_height BETWEEN 0 AND 31)),
    CONSTRAINT knowledge_placement_pkey PRIMARY KEY (route, notebook_id, placement_id),
    CONSTRAINT knowledge_placement_route_notebook_id_document_id_key UNIQUE (route, notebook_id, document_id),
    CONSTRAINT knowledge_placement_route_notebook_id_parent_id_position_key UNIQUE NULLS NOT DISTINCT (route, notebook_id, parent_id, "position") DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE content.knowledge_publication (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    publication_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    lifecycle_generation bigint DEFAULT 0 NOT NULL,
    CONSTRAINT knowledge_publication_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT knowledge_publication_check CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_publication_check1 CHECK ((route = ((get_byte(uuid_send(publication_id), 10) * 256) + get_byte(uuid_send(publication_id), 11)))),
    CONSTRAINT knowledge_publication_lifecycle_generation_check CHECK ((lifecycle_generation >= 0)),
    CONSTRAINT knowledge_publication_published_at_check CHECK (isfinite(published_at)),
    CONSTRAINT knowledge_publication_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_publication_pkey PRIMARY KEY (route, document_id, publication_id),
    CONSTRAINT knowledge_publication_selection_identity_key UNIQUE (route, document_id, lifecycle_generation, revision_id, publication_id)
);

CREATE TABLE content.knowledge_publication_selection (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    lifecycle_generation bigint NOT NULL,
    revision_id uuid NOT NULL,
    publication_id uuid NOT NULL,
    CONSTRAINT knowledge_publication_selection_check CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_publication_selection_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT knowledge_publication_selection_check2 CHECK ((route = ((get_byte(uuid_send(publication_id), 10) * 256) + get_byte(uuid_send(publication_id), 11)))),
    CONSTRAINT knowledge_publication_selection_lifecycle_generation_check CHECK ((lifecycle_generation >= 0)),
    CONSTRAINT knowledge_publication_selection_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_publication_selection_pkey PRIMARY KEY (route, document_id, lifecycle_generation, revision_id)
);

CREATE TABLE content.knowledge_revision (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    title text NOT NULL,
    language text,
    canonical_bytes bytea NOT NULL,
    body_sha256 bytea NOT NULL,
    licence text NOT NULL,
    subject_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    author_account_id uuid,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    reference_manifest jsonb DEFAULT '[]'::jsonb NOT NULL,
    copy_provenance jsonb,
    block_ids text[] GENERATED ALWAYS AS (content.knowledge_block_ids(canonical_bytes)) STORED,
    media_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    private_basis_known boolean DEFAULT false NOT NULL,
    private_basis_document_id uuid,
    private_basis_revision_id uuid,
    CONSTRAINT knowledge_revision_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT knowledge_revision_canonical_bytes_check CHECK ((octet_length(canonical_bytes) <= 2097152)),
    CONSTRAINT knowledge_revision_check CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_revision_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT knowledge_revision_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_revision_language_check CHECK (((language IS NULL) OR (char_length(language) BETWEEN 1 AND 64))),
    CONSTRAINT knowledge_revision_licence_check CHECK ((char_length(licence) BETWEEN 1 AND 128)),
    CONSTRAINT knowledge_revision_media_ids_check CHECK (((cardinality(media_ids) <= 32) AND (array_position(media_ids, NULL::uuid) IS NULL))),
    CONSTRAINT knowledge_revision_private_basis_check CHECK (((num_nonnulls(private_basis_document_id, private_basis_revision_id) = 0) OR (private_basis_known AND (num_nonnulls(private_basis_document_id, private_basis_revision_id) = 2)))),
    CONSTRAINT knowledge_revision_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_revision_subject_ids_check CHECK ((cardinality(subject_ids) <= 64)),
    CONSTRAINT knowledge_revision_title_check CHECK ((char_length(title) BETWEEN 1 AND 512)),
    CONSTRAINT knowledge_revision_pkey PRIMARY KEY (route, document_id, revision_id)
);

CREATE TABLE content.knowledge_structure_change (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    revision_number bigint NOT NULL,
    placement_id uuid NOT NULL,
    action text NOT NULL,
    previous_parent_id uuid,
    previous_position numeric(38,0),
    parent_id uuid,
    "position" numeric(38,0) NOT NULL,
    CONSTRAINT knowledge_structure_change_action_check CHECK ((action = ANY (ARRAY['placement_added'::text, 'placement_moved'::text, 'placement_reordered'::text, 'order_rebalanced'::text]))),
    CONSTRAINT knowledge_structure_change_check CHECK (((action = 'placement_added'::text) = (previous_position IS NULL))),
    CONSTRAINT knowledge_structure_change_check1 CHECK ((route = ((get_byte(uuid_send(placement_id), 10) * 256) + get_byte(uuid_send(placement_id), 11)))),
    CONSTRAINT knowledge_structure_change_position_check CHECK (("position" >= (0)::numeric)),
    CONSTRAINT knowledge_structure_change_pkey PRIMARY KEY (route, notebook_id, revision_number, placement_id)
);

CREATE TABLE content.knowledge_structure_page (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    page_id uuid NOT NULL,
    placement_id uuid NOT NULL,
    document_id uuid NOT NULL,
    parent_id uuid,
    "position" numeric(38,0) NOT NULL,
    tree_height smallint NOT NULL,
    left_page_id uuid,
    right_page_id uuid,
    CONSTRAINT knowledge_structure_page_check CHECK ((route = ((get_byte(uuid_send(page_id), 10) * 256) + get_byte(uuid_send(page_id), 11)))),
    CONSTRAINT knowledge_structure_page_check1 CHECK ((route = ((get_byte(uuid_send(placement_id), 10) * 256) + get_byte(uuid_send(placement_id), 11)))),
    CONSTRAINT knowledge_structure_page_check2 CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_structure_page_position_check CHECK (("position" >= (0)::numeric)),
    CONSTRAINT knowledge_structure_page_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_structure_page_tree_height_check CHECK ((tree_height BETWEEN 1 AND 63)),
    CONSTRAINT knowledge_structure_page_pkey PRIMARY KEY (route, notebook_id, page_id)
);

CREATE TABLE content.knowledge_structure_parent_root (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    parent_id uuid,
    revision_number bigint NOT NULL,
    root_page_id uuid,
    CONSTRAINT knowledge_structure_parent_ro_route_notebook_id_parent_id_r_key UNIQUE NULLS NOT DISTINCT (route, notebook_id, parent_id, revision_number)
);

CREATE TABLE content.knowledge_structure_revision (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    revision_number bigint DEFAULT 1 NOT NULL,
    history_complete boolean DEFAULT false NOT NULL,
    change_kind text DEFAULT 'legacy'::text NOT NULL,
    CONSTRAINT knowledge_structure_revision_change_kind_check CHECK ((change_kind = ANY (ARRAY['legacy'::text, 'baseline'::text, 'notebook_created'::text, 'placement_added'::text, 'placement_moved'::text, 'placement_reordered'::text]))),
    CONSTRAINT knowledge_structure_revision_check CHECK ((route = ((get_byte(uuid_send(notebook_id), 10) * 256) + get_byte(uuid_send(notebook_id), 11)))),
    CONSTRAINT knowledge_structure_revision_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT knowledge_structure_revision_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_structure_revision_revision_number_check CHECK ((revision_number > 0)),
    CONSTRAINT knowledge_structure_revision_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT knowledge_structure_revision_number_key UNIQUE (route, notebook_id, revision_number),
    CONSTRAINT knowledge_structure_revision_pkey PRIMARY KEY (route, notebook_id, revision_id)
);

CREATE TABLE content.manuscript (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    document_id uuid NOT NULL,
    author_account_id uuid NOT NULL,
    head_revision_id uuid NOT NULL,
    published_revision_id uuid,
    copy_source_revision_id uuid,
    visibility text DEFAULT 'draft'::text NOT NULL,
    availability text DEFAULT 'available'::text NOT NULL,
    author_erased boolean DEFAULT false NOT NULL,
    security_revision bigint DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    CONSTRAINT manuscript_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT manuscript_check CHECK (((copy_source_revision_id IS NULL) OR (catalogue_id = document_id))),
    CONSTRAINT manuscript_check1 CHECK ((route = ((get_byte(uuid_send(author_account_id), 10) * 256) + get_byte(uuid_send(author_account_id), 11)))),
    CONSTRAINT manuscript_check2 CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT manuscript_check3 CHECK (((visibility <> 'published'::text) OR (catalogue_id = document_id))),
    CONSTRAINT manuscript_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT manuscript_published_check CHECK ((((published_revision_id IS NULL) OR (catalogue_id = document_id)) AND ((visibility = 'taken_down'::text) OR ((visibility = 'published'::text) = (published_revision_id IS NOT NULL))))),
    CONSTRAINT manuscript_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT manuscript_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT manuscript_updated_at_check CHECK (isfinite(updated_at)),
    CONSTRAINT manuscript_visibility_check CHECK ((visibility = ANY (ARRAY['draft'::text, 'published'::text, 'taken_down'::text]))),
    CONSTRAINT manuscript_pkey PRIMARY KEY (route, catalogue_id, document_id),
    CONSTRAINT manuscript_route_document_id_key UNIQUE (route, document_id)
);

CREATE TABLE content.manuscript_revision (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    document_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    base_security_revision bigint NOT NULL,
    title text,
    body bytea,
    body_sha256 bytea,
    licence text,
    subject_ids uuid[] NOT NULL,
    media_ids uuid[] NOT NULL,
    availability text DEFAULT 'available'::text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    recorded_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    CONSTRAINT manuscript_revision_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT manuscript_revision_base_security_revision_check CHECK ((base_security_revision > 0)),
    CONSTRAINT manuscript_revision_body_check CHECK ((octet_length(body) BETWEEN 1 AND 2097152)),
    CONSTRAINT manuscript_revision_check CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT manuscript_revision_check1 CHECK ((NOT (body_sha256 IS DISTINCT FROM sha256(body)))),
    CONSTRAINT manuscript_revision_check2 CHECK ((((availability = 'available'::text) AND (title IS NOT NULL) AND (body IS NOT NULL) AND (licence IS NOT NULL)) OR ((availability = 'erased'::text) AND (title IS NULL) AND (body IS NULL) AND (licence IS NULL) AND (cardinality(subject_ids) = 0) AND (cardinality(media_ids) = 0)))),
    CONSTRAINT manuscript_revision_licence_check CHECK (((char_length(licence) BETWEEN 1 AND 128) AND (licence ~ '^[A-Za-z0-9.+-]+$'::text))),
    CONSTRAINT manuscript_revision_media_ids_check CHECK (((cardinality(media_ids) <= 32) AND (array_position(media_ids, NULL::uuid) IS NULL))),
    CONSTRAINT manuscript_revision_recorded_at_check CHECK (isfinite(recorded_at)),
    CONSTRAINT manuscript_revision_subject_ids_check CHECK (((cardinality(subject_ids) <= 128) AND (array_position(subject_ids, NULL::uuid) IS NULL))),
    CONSTRAINT manuscript_revision_title_check CHECK (((char_length(title) BETWEEN 1 AND 256) AND (btrim(title) <> ''::text))),
    CONSTRAINT manuscript_revision_pkey PRIMARY KEY (route, catalogue_id, document_id, revision_id),
    CONSTRAINT manuscript_revision_route_revision_id_key UNIQUE (route, revision_id)
);
ALTER TABLE ONLY content.manuscript_revision ALTER COLUMN body SET COMPRESSION lz4;

CREATE TABLE content.manuscript_revision_restriction (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    document_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    mode text NOT NULL,
    security_revision bigint NOT NULL,
    restricted_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    lifted_at timestamp with time zone,
    CONSTRAINT manuscript_revision_restriction_lifted_at_check CHECK (isfinite(lifted_at)),
    CONSTRAINT manuscript_revision_restriction_mode_check CHECK ((mode = ANY (ARRAY['public'::text, 'hard'::text]))),
    CONSTRAINT manuscript_revision_restriction_restricted_at_check CHECK (isfinite(restricted_at)),
    CONSTRAINT manuscript_revision_restriction_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT manuscript_revision_restriction_pkey PRIMARY KEY (route, decision_id)
);

CREATE TABLE content.media (
    trashed boolean DEFAULT false NOT NULL,
    CONSTRAINT media_trashed_check CHECK (NOT trashed OR (erased AND state IN ('uploaded','available'))),
    CONSTRAINT media_collection_state_check CHECK (NOT collection_pending OR state IN ('reserved','rejected')),
    route integer NOT NULL,
    media_id uuid NOT NULL,
    container_id uuid NOT NULL,
    uploader_id uuid,
    reservation_request_id text,
    purpose text NOT NULL,
    media_type text,
    byte_count bigint,
    declared_sha256 text,
    actual_byte_count bigint,
    sha256 text,
    state text NOT NULL,
    decision text,
    key text NOT NULL,
    claimed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    transaction_id uuid NOT NULL,
    erased boolean DEFAULT false NOT NULL,
    collection_pending boolean DEFAULT false NOT NULL,
    source_url text,
    credit jsonb,
    provenance jsonb,
    taken_down boolean DEFAULT false NOT NULL,
    security_revision bigint DEFAULT 0 NOT NULL,
    width integer,
    height integer,
    thumbhash bytea,
    average_color text,
    crop integer[],
    focal_x real,
    focal_y real,
    claimed_item_id uuid,
    claimed_realm_id uuid,
    knowledge_publication_generation bigint,
    reservation_place_id uuid,
    reservation_subject_id uuid,
    claimed_document_id uuid,
    CONSTRAINT media_actual_byte_count_check CHECK (((actual_byte_count IS NULL) OR (actual_byte_count > 0))),
    CONSTRAINT media_avatar_owner_check CHECK (((purpose <> 'avatar'::text) OR ((container_id = uploader_id) AND (source_url IS NULL) AND (credit IS NULL) AND (provenance IS NULL)))),
    CONSTRAINT media_byte_count_check CHECK ((byte_count BETWEEN 1 AND 20971520)),
    CONSTRAINT media_check CHECK ((route = ((get_byte(uuid_send(media_id), 10) * 256) + get_byte(uuid_send(media_id), 11)))),
    CONSTRAINT media_check1 CHECK ((route = ((get_byte(uuid_send(container_id), 10) * 256) + get_byte(uuid_send(container_id), 11)))),
    CONSTRAINT media_check2 CHECK ((key = (('m/'::text || (media_id)::text) || '/original'::text))),
    CONSTRAINT media_check3 CHECK (((sha256 IS NULL) OR (declared_sha256 IS NULL) OR (sha256 = declared_sha256))),
    CONSTRAINT media_check5 CHECK (((claimed_at IS NULL) OR (state = 'available'::text))),
    CONSTRAINT media_check6 CHECK (((NOT collection_pending) OR (claimed_at IS NULL))),
    CONSTRAINT media_check7 CHECK ((NOT (collection_pending AND erased))),
    CONSTRAINT media_claimed_item_check CHECK (((claimed_item_id IS NULL) OR ((purpose = 'post-image'::text) AND (claimed_at IS NOT NULL)))),
    CONSTRAINT media_claimed_item_route_check CHECK ((route = ((get_byte(uuid_send(claimed_item_id), 10) * 256) + get_byte(uuid_send(claimed_item_id), 11)))),
    CONSTRAINT media_cover_metadata_size CHECK (((purpose <> 'cover'::text) OR ((char_length(source_url) BETWEEN 1 AND 2048) AND (octet_length(convert_to((credit)::text, 'UTF8'::name)) <= 8192) AND ((char_length((credit ->> 'rightsHolder'::text)) >= 1) AND (char_length((credit ->> 'rightsHolder'::text)) <= 1024)) AND ((char_length(((credit -> 'via'::text) ->> 'name'::text)) >= 1) AND (char_length(((credit -> 'via'::text) ->> 'name'::text)) <= 1024)) AND ((char_length(((credit -> 'via'::text) ->> 'url'::text)) >= 1) AND (char_length(((credit -> 'via'::text) ->> 'url'::text)) <= 1024)) AND ((char_length((credit ->> 'license'::text)) >= 1) AND (char_length((credit ->> 'license'::text)) <= 128)) AND (((credit ->> 'license'::text) ~ '^[A-Za-z0-9.+-]+$'::text) OR ((credit ->> 'license'::text) ~ '^LicenseRef-[A-Za-z0-9.-]+$'::text)) AND (octet_length(convert_to((provenance)::text, 'UTF8'::name)) <= 65536) AND ((jsonb_array_length((provenance -> 'references'::text)) >= 1) AND (jsonb_array_length((provenance -> 'references'::text)) <= 128))))),
    CONSTRAINT media_cover_provenance_check CHECK (((purpose <> 'cover'::text) OR (((source_url IS NOT NULL) AND (source_url ~ '^https://[^[:space:]]+$'::text) AND (char_length(source_url) <= 2048) AND (credit IS NOT NULL) AND (jsonb_typeof(credit) = 'object'::text) AND (jsonb_typeof((credit -> 'rightsHolder'::text)) = 'string'::text) AND ((char_length((credit ->> 'rightsHolder'::text)) >= 1) AND (char_length((credit ->> 'rightsHolder'::text)) <= 1024)) AND (jsonb_typeof((credit -> 'via'::text)) = 'object'::text) AND (jsonb_typeof(((credit -> 'via'::text) -> 'name'::text)) = 'string'::text) AND ((char_length(((credit -> 'via'::text) ->> 'name'::text)) >= 1) AND (char_length(((credit -> 'via'::text) ->> 'name'::text)) <= 1024)) AND (((credit -> 'via'::text) ->> 'url'::text) ~ '^https://[^[:space:]]+$'::text) AND (jsonb_typeof((credit -> 'license'::text)) = 'string'::text) AND (char_length((credit ->> 'license'::text)) > 0) AND (jsonb_typeof((credit -> 'obligations'::text)) = 'array'::text) AND (provenance IS NOT NULL) AND (jsonb_typeof(provenance) = 'object'::text) AND ((provenance ->> 'source'::text) ~ '^[a-z][a-z0-9_-]{0,31}$'::text) AND (char_length((provenance ->> 'external_id'::text)) > 0) AND (char_length((provenance ->> 'record_revision'::text)) > 0) AND ((provenance ->> 'digest'::text) ~ '^[0-9a-f]{64}$'::text) AND (char_length((provenance ->> 'converter_revision'::text)) > 0) AND ((provenance ->> 'field_group'::text) = 'cover'::text) AND (jsonb_typeof((provenance -> 'references'::text)) = 'array'::text) AND ((jsonb_array_length((provenance -> 'references'::text)) >= 1) AND (jsonb_array_length((provenance -> 'references'::text)) <= 128))) IS TRUE))),
    CONSTRAINT media_crop_check CHECK (((crop IS NULL) OR ((array_ndims(crop) = 1) AND (array_lower(crop, 1) = 1) AND (cardinality(crop) = 4) AND (array_position(crop, NULL::integer) IS NULL) AND (crop[1] >= 0) AND (crop[2] >= 0) AND (crop[3] >= 1) AND (crop[4] >= 1)))),
    CONSTRAINT media_decision_check CHECK (((decision IS NULL) OR (char_length(decision) > 0))),
    CONSTRAINT media_declared_measurements_check CHECK (((purpose = 'cover'::text) OR ((byte_count IS NOT NULL) AND (media_type IS NOT NULL)))),
    CONSTRAINT media_declared_sha256_check CHECK ((declared_sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT media_focal_point_check CHECK ((((focal_x IS NULL) AND (focal_y IS NULL)) OR ((focal_x IS NOT NULL) AND (focal_y IS NOT NULL) AND (focal_x >= (0)::double precision) AND (focal_x <= (1)::double precision) AND (focal_y >= (0)::double precision) AND (focal_y <= (1)::double precision)))),
    CONSTRAINT media_document_browser_provenance_check CHECK (((purpose NOT IN ('knowledge-image','blog-image')) OR ((source_url IS NULL) AND (credit IS NULL) AND (provenance IS NULL) AND (claimed_item_id IS NULL) AND (claimed_realm_id IS NULL)))),
    CONSTRAINT media_knowledge_publication_generation_check CHECK (((knowledge_publication_generation IS NULL) OR ((purpose = 'knowledge-image'::text) AND (claimed_at IS NOT NULL) AND (knowledge_publication_generation >= 0)))),
    CONSTRAINT media_manuscript_claim_check CHECK (
CASE
    WHEN (purpose = 'manuscript-image'::text) THEN ((source_url IS NULL) AND (credit IS NULL) AND (provenance IS NULL) AND (claimed_item_id IS NULL) AND (claimed_realm_id IS NULL) AND ((claimed_at IS NULL) = (claimed_document_id IS NULL)) AND (route = ((get_byte(uuid_send(uploader_id), 10) * 256) + get_byte(uuid_send(uploader_id), 11))))
    ELSE (claimed_document_id IS NULL)
END),
    CONSTRAINT media_measurements_check CHECK (((((state = 'reserved'::text) AND (actual_byte_count IS NULL) AND (sha256 IS NULL) AND (decision IS NULL) AND (claimed_at IS NULL)) OR ((state = ANY (ARRAY['uploaded'::text, 'available'::text, 'rejected'::text])) AND (byte_count IS NOT NULL) AND (media_type IS NOT NULL) AND (actual_byte_count IS NOT NULL) AND (actual_byte_count = byte_count) AND (sha256 IS NOT NULL) AND (((state = 'uploaded'::text) AND (decision IS NULL) AND (claimed_at IS NULL)) OR ((state = 'available'::text) AND (decision IS NULL)) OR ((state = 'rejected'::text) AND (decision IS NOT NULL) AND (claimed_at IS NULL)))) OR ((purpose = 'cover'::text) AND (state = 'rejected'::text) AND (byte_count IS NULL) AND (media_type IS NULL) AND (actual_byte_count IS NULL) AND (sha256 IS NULL) AND (declared_sha256 IS NULL) AND (decision IS NOT NULL) AND (claimed_at IS NULL))) IS TRUE)),
    CONSTRAINT media_media_type_check CHECK ((media_type = ANY (ARRAY['image/avif'::text, 'image/gif'::text, 'image/jpeg'::text, 'image/png'::text, 'image/webp'::text]))),
    CONSTRAINT media_publication_binding_check CHECK ((((reservation_place_id IS NULL) AND (reservation_subject_id IS NULL)) OR ((purpose = 'post-image'::text) AND (reservation_place_id IS NOT NULL)))),
    CONSTRAINT media_purpose_check CHECK ((purpose = ANY (ARRAY['post-image'::text, 'cover'::text, 'avatar'::text, 'realm-icon'::text, 'realm-banner'::text, 'knowledge-image'::text, 'blog-image'::text, 'zone-avatar'::text, 'zone-header-artwork'::text, 'manuscript-image'::text]))),
    CONSTRAINT media_realm_asset_check CHECK (((purpose <> ALL (ARRAY['realm-icon'::text, 'realm-banner'::text])) OR ((source_url IS NULL) AND (credit IS NULL) AND (provenance IS NULL) AND (claimed_item_id IS NULL)))),
    CONSTRAINT media_realm_claim_check CHECK (((claimed_realm_id IS NULL) OR ((purpose = ANY (ARRAY['realm-icon'::text, 'realm-banner'::text])) AND (claimed_realm_id = container_id) AND (claimed_at IS NOT NULL)))),
    CONSTRAINT media_reservation_request_id_check CHECK ((char_length(reservation_request_id) BETWEEN 1 AND 255)),
    CONSTRAINT media_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT media_security_revision_check CHECK ((security_revision >= 0)),
    CONSTRAINT media_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT media_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'uploaded'::text, 'available'::text, 'rejected'::text]))),
    CONSTRAINT media_pkey PRIMARY KEY (route, media_id),
    CONSTRAINT media_route_key_key UNIQUE (route, key),
    CONSTRAINT media_route_uploader_id_reservation_request_id_key UNIQUE (route, uploader_id, reservation_request_id)
);

CREATE TABLE content.media_variant (
    route integer NOT NULL,
    media_id uuid NOT NULL,
    format text NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    media_type text NOT NULL,
    byte_count bigint NOT NULL,
    sha256 text NOT NULL,
    key text NOT NULL,
    transaction_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT media_variant_byte_count_check CHECK ((byte_count > 0)),
    CONSTRAINT media_variant_check CHECK ((((format = 'avif'::text) AND (media_type = 'image/avif'::text)) OR ((format = 'webp'::text) AND (media_type = 'image/webp'::text)))),
    CONSTRAINT media_variant_check1 CHECK ((key = ((((('m/'::text || (media_id)::text) || '/'::text) || format) || '-'::text) || (width)::text))),
    CONSTRAINT media_variant_format_check CHECK ((format = ANY (ARRAY['avif'::text, 'webp'::text]))),
    CONSTRAINT media_variant_height_check CHECK ((height > 0)),
    CONSTRAINT media_variant_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT media_variant_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT media_variant_width_check CHECK ((width BETWEEN 1 AND 2560)),
    CONSTRAINT media_variant_width_ladder_check CHECK (((width < 320) OR (width = ANY (ARRAY[320, 640, 960, 1280, 1920, 2560])))),
    CONSTRAINT media_variant_pkey PRIMARY KEY (route, media_id, format, width),
    CONSTRAINT media_variant_route_key_key UNIQUE (route, key)
);

CREATE TABLE content.moderation_appeal (
    route integer NOT NULL,
    appeal_id uuid NOT NULL,
    decision_id uuid NOT NULL,
    appellant_account_id uuid,
    statement text,
    thread_id uuid,
    board_id uuid,
    created_at timestamp with time zone NOT NULL,
    outcome text,
    resolver_account_id uuid,
    resolver_statement text,
    resolved_at timestamp with time zone,
    manuscript_id uuid,
    CONSTRAINT moderation_appeal_check CHECK ((route = ((get_byte(uuid_send(appeal_id), 10) * 256) + get_byte(uuid_send(appeal_id), 11)))),
    CONSTRAINT moderation_appeal_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT moderation_appeal_check2 CHECK (((appellant_account_id IS NULL) = (statement IS NULL))),
    CONSTRAINT moderation_appeal_check3 CHECK (((resolver_account_id IS NULL) = (resolver_statement IS NULL))),
    CONSTRAINT moderation_appeal_check4 CHECK ((((outcome IS NULL) AND (resolver_account_id IS NULL) AND (resolved_at IS NULL)) OR ((outcome IS NOT NULL) AND (resolved_at IS NOT NULL)))),
    CONSTRAINT moderation_appeal_check5 CHECK ((((manuscript_id IS NOT NULL) AND (board_id IS NULL) AND (thread_id IS NULL)) OR ((manuscript_id IS NULL) AND (board_id IS NOT NULL) AND (thread_id IS NOT NULL)))),
    CONSTRAINT moderation_appeal_outcome_check CHECK ((outcome = ANY (ARRAY['upheld'::text, 'reversed'::text]))),
    CONSTRAINT moderation_appeal_resolver_statement_check CHECK ((char_length(resolver_statement) BETWEEN 1 AND 2000)),
    CONSTRAINT moderation_appeal_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT moderation_appeal_statement_check CHECK ((char_length(statement) BETWEEN 1 AND 2000)),
    CONSTRAINT moderation_appeal_pkey PRIMARY KEY (route, appeal_id),
    CONSTRAINT moderation_appeal_route_decision_id_key UNIQUE (route, decision_id)
);

CREATE TABLE content.moderation_appeal_board (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    appeal_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    pending boolean NOT NULL,
    CONSTRAINT moderation_appeal_board_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT moderation_appeal_board_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT moderation_appeal_board_pkey PRIMARY KEY (route, board_id, appeal_id)
);

CREATE TABLE content.moderation_decision (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    action text NOT NULL,
    statement text NOT NULL,
    decider_account_id uuid,
    decided_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    security_revision bigint NOT NULL,
    recorded_transaction_id uuid,
    board_id uuid,
    revision_id uuid,
    manuscript_revision_id uuid,
    prior_visibility text,
    manuscript_id uuid GENERATED ALWAYS AS (
CASE
    WHEN (target_kind = 'manuscript'::text) THEN target_id
    ELSE NULL::uuid
END) STORED,
    CONSTRAINT moderation_decision_action_check CHECK ((action = 'takedown'::text)),
    CONSTRAINT moderation_decision_check CHECK ((route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT moderation_decision_check1 CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT moderation_decision_check2 CHECK (
CASE
    WHEN (target_kind = 'manuscript'::text) THEN ((board_id IS NULL) AND (num_nonnulls(manuscript_revision_id, prior_visibility) = 1) AND (prior_visibility IS DISTINCT FROM 'protected'::text))
    WHEN ((target_kind = ANY (ARRAY['thread'::text, 'post'::text])) AND (revision_id IS NULL)) THEN ((manuscript_revision_id IS NULL) AND (prior_visibility IS NOT NULL))
    ELSE ((manuscript_revision_id IS NULL) AND (prior_visibility IS NULL))
END),
    CONSTRAINT moderation_decision_prior_visibility_check CHECK ((prior_visibility = ANY (ARRAY['draft'::text, 'published'::text, 'protected'::text]))),
    CONSTRAINT moderation_decision_revision_target_check CHECK (((revision_id IS NULL) OR (target_kind = 'post'::text))),
    CONSTRAINT moderation_decision_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT moderation_decision_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT moderation_decision_statement_check CHECK ((char_length(statement) BETWEEN 0 AND 1024)),
    CONSTRAINT moderation_decision_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text, 'manuscript'::text]))),
    CONSTRAINT moderation_decision_pkey PRIMARY KEY (route, decision_id),
    CONSTRAINT moderation_decision_revision_identity_key UNIQUE (route, decision_id, revision_id, target_id),
    CONSTRAINT moderation_decision_route_decision_id_manuscript_id_key UNIQUE (route, decision_id, manuscript_id),
    CONSTRAINT moderation_decision_route_decision_id_manuscript_id_manuscr_key UNIQUE (route, decision_id, manuscript_id, manuscript_revision_id),
    CONSTRAINT moderation_decision_route_target_kind_target_id_security_re_key UNIQUE (route, target_kind, target_id, security_revision)
);

CREATE TABLE content.moderation_decision_board (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    decision_id uuid NOT NULL,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    decided_at timestamp with time zone NOT NULL,
    CONSTRAINT moderation_decision_board_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT moderation_decision_board_check1 CHECK ((((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)) = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT moderation_decision_board_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT moderation_decision_board_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text]))),
    CONSTRAINT moderation_decision_board_pkey PRIMARY KEY (route, board_id, decision_id)
);

CREATE TABLE content.moderation_directory_install (
    singleton boolean DEFAULT true NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    cut_route integer NOT NULL,
    cut_id uuid NOT NULL,
    after_route integer DEFAULT '-1'::integer NOT NULL,
    after_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    CONSTRAINT moderation_directory_install_after_route_check CHECK ((after_route BETWEEN '-1'::integer AND 65535)),
    CONSTRAINT moderation_directory_install_cut_route_check CHECK ((cut_route BETWEEN '-1'::integer AND 65535)),
    CONSTRAINT moderation_directory_install_generation_check CHECK ((generation > 0)),
    CONSTRAINT moderation_directory_install_singleton_check CHECK (singleton),
    CONSTRAINT moderation_directory_install_pkey PRIMARY KEY (singleton)
);

CREATE TABLE content.moderation_directory_reference (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    realm_id uuid,
    CONSTRAINT moderation_directory_reference_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT moderation_directory_reference_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT moderation_directory_reference_pkey PRIMARY KEY (route, board_id)
);

CREATE TABLE content.notice (
    route integer NOT NULL,
    recipient_id uuid NOT NULL,
    notice_id uuid NOT NULL,
    kind text NOT NULL,
    actor_id uuid,
    thread_id uuid,
    post_id uuid,
    decision_id uuid,
    report_id uuid,
    source_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    geo_context jsonb,
    CONSTRAINT notice_check CHECK ((route = ((get_byte(uuid_send(recipient_id), 10) * 256) + get_byte(uuid_send(recipient_id), 11)))),
    CONSTRAINT notice_check1 CHECK ((route = ((get_byte(uuid_send(notice_id), 10) * 256) + get_byte(uuid_send(notice_id), 11)))),
    CONSTRAINT notice_geo_context_check CHECK ((((kind = 'geo_subscription'::text) AND (geo_context IS NOT NULL) AND (jsonb_typeof(geo_context) = 'object'::text)) OR ((kind <> 'geo_subscription'::text) AND (geo_context IS NULL)))),
    CONSTRAINT notice_kind_check CHECK ((kind = ANY (ARRAY['reply'::text, 'mention'::text, 'thread_watch'::text, 'publication_activity'::text, 'answer_change'::text, 'status_change'::text, 'discussion_view'::text, 'geo_subscription'::text, 'moderation_decision'::text]))),
    CONSTRAINT notice_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT notice_pkey PRIMARY KEY (route, notice_id)
);

CREATE TABLE content.notice_ack (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    notice_id uuid NOT NULL,
    acknowledged_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    CONSTRAINT notice_ack_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT notice_ack_check1 CHECK ((route = ((get_byte(uuid_send(notice_id), 10) * 256) + get_byte(uuid_send(notice_id), 11)))),
    CONSTRAINT notice_ack_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT notice_ack_pkey PRIMARY KEY (route, account_id, notice_id)
);

CREATE TABLE content.notice_finalization (
    route integer NOT NULL,
    recipient_id uuid NOT NULL,
    kind text NOT NULL,
    source_id uuid NOT NULL,
    sent boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT notice_finalization_check CHECK ((route = ((get_byte(uuid_send(recipient_id), 10) * 256) + get_byte(uuid_send(recipient_id), 11)))),
    CONSTRAINT notice_finalization_kind_check CHECK ((kind = ANY (ARRAY['reply'::text, 'mention'::text, 'thread_watch'::text, 'publication_activity'::text, 'answer_change'::text, 'status_change'::text, 'discussion_view'::text, 'geo_subscription'::text]))),
    CONSTRAINT notice_finalization_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT notice_finalization_pkey PRIMARY KEY (route, recipient_id, kind, source_id)
);

CREATE TABLE content.notice_seen (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    seen_notice_id uuid NOT NULL,
    seen_at timestamp with time zone NOT NULL,
    seen_created_at timestamp with time zone NOT NULL,
    CONSTRAINT notice_seen_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT notice_seen_check1 CHECK ((route = ((get_byte(uuid_send(seen_notice_id), 10) * 256) + get_byte(uuid_send(seen_notice_id), 11)))),
    CONSTRAINT notice_seen_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT notice_seen_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE content.notice_seen_command (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    operation text NOT NULL,
    receipt_key text NOT NULL,
    notice_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT notice_seen_command_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT notice_seen_command_check1 CHECK ((route = ((get_byte(uuid_send(notice_id), 10) * 256) + get_byte(uuid_send(notice_id), 11)))),
    CONSTRAINT notice_seen_command_operation_check CHECK ((operation = ANY (ARRAY['notifications.mark_seen'::text, 'notifications.mark_one_seen'::text]))),
    CONSTRAINT notice_seen_command_receipt_key_check CHECK ((receipt_key ~ '^rk1[.](0|[1-9][0-9]{0,2})[.][a-zA-Z0-9_-]{43}$'::text)),
    CONSTRAINT notice_seen_command_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT notice_seen_command_pkey PRIMARY KEY (route, account_id, operation, receipt_key)
);

CREATE TABLE content.operation (
    route integer NOT NULL,
    operation_id uuid NOT NULL,
    initiator_account_id uuid,
    author_account_id uuid,
    thread_id uuid NOT NULL,
    actor_kind text NOT NULL,
    actor_account_id uuid,
    actor_client_id text,
    actor_scopes text[] NOT NULL,
    actor_requested_by text,
    actor_authn_epoch bigint NOT NULL,
    empty_scope boolean NOT NULL,
    upper_created_at timestamp with time zone,
    upper_post_id uuid,
    requested_at timestamp with time zone NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    native_workflow_id text,
    source_epoch integer,
    source_partition integer,
    source_position bigint,
    source_event_index integer,
    source_digest text,
    original_minimum_authn_epoch text,
    original_operator_account_id uuid,
    original_delegation_transaction_id uuid,
    original_delegation_issued_valid text,
    creation_command_kind text,
    creation_idempotency_key text,
    creation_request_digest text,
    creation_target_route integer,
    creation_target_id uuid,
    anchor_post_id uuid NOT NULL,
    CONSTRAINT operation_actor_authn_epoch_check CHECK ((actor_authn_epoch BETWEEN 1 AND '9007199254740991'::bigint)),
    CONSTRAINT operation_actor_client_id_check CHECK ((char_length(actor_client_id) BETWEEN 1 AND 1024)),
    CONSTRAINT operation_actor_kind_check CHECK ((actor_kind = 'account'::text)),
    CONSTRAINT operation_actor_requested_by_check CHECK ((actor_requested_by ~ '^urn:rezics:request:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)),
    CONSTRAINT operation_actor_scopes_check CHECK (content.operation_scopes_valid(actor_scopes)),
    CONSTRAINT operation_anchor_post_id_check CHECK (content.operation_routable_uuid(anchor_post_id)),
    CONSTRAINT operation_anchor_post_route CHECK ((route = ((get_byte(uuid_send(anchor_post_id), 10) * 256) + get_byte(uuid_send(anchor_post_id), 11)))),
    CONSTRAINT operation_check CHECK ((actor_account_id = initiator_account_id)),
    CONSTRAINT operation_check1 CHECK ((route = ((get_byte(uuid_send(operation_id), 10) * 256) + get_byte(uuid_send(operation_id), 11)))),
    CONSTRAINT operation_check2 CHECK (((route >> 4) = (((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)) >> 4))),
    CONSTRAINT operation_check3 CHECK (((empty_scope AND (upper_created_at IS NULL) AND (upper_post_id IS NULL)) OR ((NOT empty_scope) AND (upper_created_at IS NOT NULL) AND (upper_post_id IS NOT NULL) AND isfinite(upper_created_at) AND (upper_created_at <= requested_at) AND (SUBSTRING(uuid_send(upper_post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2))))),
    CONSTRAINT operation_check4 CHECK (((num_nonnulls(native_workflow_id, source_epoch, source_partition, source_position, source_event_index) = 0) OR ((num_nonnulls(native_workflow_id, source_epoch, source_partition, source_position, source_event_index) = 5) AND (source_epoch > 0) AND (source_partition = (route >> 4)) AND (source_position > 0) AND (source_event_index >= 0) AND (native_workflow_id = ((((((((('fx:'::text || source_epoch) || ':'::text) || source_partition) || ':'::text) || source_position) || ':'::text) || source_event_index) || ':content_author_erase_'::text) || operation_id))))),
    CONSTRAINT operation_creation_command_kind_check CHECK ((creation_command_kind = 'content.author-erasure'::text)),
    CONSTRAINT operation_creation_idempotency_key_check CHECK ((creation_idempotency_key ~ '^[!-~]{1,255}$'::text)),
    CONSTRAINT operation_creation_request_digest_check CHECK ((creation_request_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT operation_creation_target_id_check CHECK (content.operation_routable_uuid(creation_target_id)),
    CONSTRAINT operation_creation_target_route CHECK ((creation_target_route = ((get_byte(uuid_send(creation_target_id), 10) * 256) + get_byte(uuid_send(creation_target_id), 11)))),
    CONSTRAINT operation_creation_target_route_check CHECK ((creation_target_route BETWEEN 0 AND 65535)),
    CONSTRAINT operation_initiator_wire CHECK (((source_digest IS NULL) OR (content.operation_routable_uuid(operation_id) AND content.operation_routable_uuid(initiator_account_id) AND content.operation_routable_uuid(recorded_transaction_id) AND content.operation_routable_uuid(thread_id) AND content.operation_routable_uuid(author_account_id) AND content.operation_routable_uuid(upper_post_id) AND (actor_client_id ~ '^[!-~]+$'::text) AND (cardinality(actor_scopes) <= 512) AND ((actor_requested_by IS NULL) OR ((char_length(actor_requested_by) <= 128) AND (actor_requested_by ~ '^urn:rezics:request:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'::text)))))),
    CONSTRAINT operation_original_delegation_issued_valid_check CHECK ((char_length(original_delegation_issued_valid) BETWEEN 1 AND 256)),
    CONSTRAINT operation_original_delegation_transaction_id_check CHECK (content.operation_routable_uuid(original_delegation_transaction_id)),
    CONSTRAINT operation_original_minimum_authn_epoch_check CHECK ((original_minimum_authn_epoch ~ '^[1-9][0-9]{0,18}$'::text)),
    CONSTRAINT operation_original_operator_account_id_check CHECK (content.operation_routable_uuid(original_operator_account_id)),
    CONSTRAINT operation_requested_at_check CHECK (isfinite(requested_at)),
    CONSTRAINT operation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT operation_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT operation_pkey PRIMARY KEY (route, operation_id)
);

CREATE TABLE content.own_draft_progress (
    singleton integer NOT NULL,
    after_route integer NOT NULL,
    after_thread uuid NOT NULL,
    after_post uuid NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT own_draft_progress_after_route_check CHECK ((after_route BETWEEN 0 AND 65535)),
    CONSTRAINT own_draft_progress_singleton_check CHECK ((singleton = 0)),
    CONSTRAINT own_draft_progress_pkey PRIMARY KEY (singleton)
);

CREATE TABLE content.party_locator (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    kind text NOT NULL,
    due_at timestamp with time zone NOT NULL,
    owner_route integer NOT NULL,
    owner_id uuid NOT NULL,
    CONSTRAINT party_locator_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT party_locator_check1 CHECK ((owner_route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)))),
    CONSTRAINT party_locator_due_at_check CHECK (isfinite(due_at)),
    CONSTRAINT party_locator_kind_check CHECK ((kind = ANY (ARRAY['decision'::text, 'operation'::text, 'appellant'::text, 'resolver'::text]))),
    CONSTRAINT party_locator_owner_route_check CHECK ((owner_route BETWEEN 0 AND 65535)),
    CONSTRAINT party_locator_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT party_locator_pkey PRIMARY KEY (route, account_id, kind, due_at, owner_id)
);

CREATE TABLE content.post (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    reply_to_post_id uuid,
    author_account_id uuid NOT NULL,
    head_revision_id uuid NOT NULL,
    visibility text NOT NULL,
    security_revision bigint NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    availability text DEFAULT 'available'::text NOT NULL,
    deleted_at timestamp with time zone,
    purge_started_at timestamp with time zone,
    purge_completed boolean DEFAULT false NOT NULL,
    author_erased boolean DEFAULT false NOT NULL,
    draft_locator_pending boolean DEFAULT true NOT NULL,
    hosted_locator_pending boolean,
    takedown_revision bigint,
    -- Direct replies use created_at. Drafts enter the order on first publication.
    published_from_draft_at timestamp with time zone CHECK (isfinite(published_from_draft_at)),
    CONSTRAINT post_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT post_check CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT post_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT post_check2 CHECK ((route = ((get_byte(uuid_send(reply_to_post_id), 10) * 256) + get_byte(uuid_send(reply_to_post_id), 11)))),
    CONSTRAINT post_check3 CHECK ((route = ((get_byte(uuid_send(head_revision_id), 10) * 256) + get_byte(uuid_send(head_revision_id), 11)))),
    CONSTRAINT post_check4 CHECK ((reply_to_post_id <> post_id)),
    CONSTRAINT post_deletion_state CHECK (((deleted_at IS NULL) OR (availability = 'erased'::text))),
    CONSTRAINT post_purge_state CHECK ((((purge_started_at IS NULL) OR (availability = 'erased'::text)) AND ((NOT purge_completed) OR (purge_started_at IS NOT NULL)))),
    CONSTRAINT post_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT post_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT post_takedown_revision_check CHECK (((takedown_revision IS NULL) OR ((visibility = 'taken_down'::text) AND (takedown_revision > 0) AND (takedown_revision <= security_revision)))),
    CONSTRAINT post_visibility_check CHECK ((visibility = ANY (ARRAY['published'::text, 'draft'::text, 'protected'::text, 'taken_down'::text]))),
    CONSTRAINT post_pkey PRIMARY KEY (route, post_id),
    CONSTRAINT post_route_thread_id_post_id_key UNIQUE (route, thread_id, post_id)
);

CREATE TABLE content.post_revision_restriction (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    mode text NOT NULL,
    security_revision bigint NOT NULL,
    restricted_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    lifted_at timestamp with time zone,
    CONSTRAINT post_revision_restriction_check CHECK ((route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT post_revision_restriction_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT post_revision_restriction_check2 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT post_revision_restriction_check3 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT post_revision_restriction_mode_check CHECK ((mode = ANY (ARRAY['public'::text, 'hard'::text]))),
    CONSTRAINT post_revision_restriction_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT post_revision_restriction_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT post_revision_restriction_pkey PRIMARY KEY (route, decision_id)
);

CREATE TABLE content.protected_work_placement (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    publication_revision_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    body_language text NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    withdrawn boolean DEFAULT false NOT NULL,
    CONSTRAINT protected_work_placement_body_language_check CHECK ((char_length(body_language) BETWEEN 1 AND 63)),
    CONSTRAINT protected_work_placement_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT protected_work_placement_home CHECK (((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11))) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(publication_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(occurrence_id) FROM 11 FOR 2)))),
    CONSTRAINT protected_work_placement_target CHECK (((SUBSTRING(uuid_send(work_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(programme_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(post_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(revision_id) FROM 11 FOR 2)))),
    CONSTRAINT protected_work_placement_pkey PRIMARY KEY (route, catalogue_id, publication_revision_id, occurrence_id, body_language)
);

CREATE TABLE content.protected_work_release_source_consent (
    route integer NOT NULL,
    consent_id uuid NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    publication_revision_id uuid CONSTRAINT protected_work_release_source__publication_revision_id_not_null NOT NULL,
    occurrence_id uuid NOT NULL,
    body_language text NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    source_post_transaction_id uuid CONSTRAINT protected_work_release_sour_source_post_transaction_id_not_null NOT NULL,
    source_thread_transaction_id uuid CONSTRAINT protected_work_release_sour_source_thread_transaction__not_null NOT NULL,
    source_post_security_revision bigint CONSTRAINT protected_work_release_sour_source_post_security_revis_not_null NOT NULL,
    source_thread_security_revision bigint CONSTRAINT protected_work_release_sour_source_thread_security_rev_not_null NOT NULL,
    state text NOT NULL,
    consent_revision bigint NOT NULL,
    CONSTRAINT protected_work_release_sourc_source_post_security_revisio_check CHECK ((source_post_security_revision >= 0)),
    CONSTRAINT protected_work_release_sourc_source_thread_security_revis_check CHECK ((source_thread_security_revision >= 0)),
    CONSTRAINT protected_work_release_source_consent_body_language_check CHECK ((char_length(body_language) BETWEEN 1 AND 63)),
    CONSTRAINT protected_work_release_source_consent_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT protected_work_release_source_consent_consent_revision_check CHECK ((consent_revision > 0)),
    CONSTRAINT protected_work_release_source_consent_foreign_homes CHECK (((SUBSTRING(uuid_send(work_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(programme_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(publication_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(occurrence_id) FROM 11 FOR 2)))),
    CONSTRAINT protected_work_release_source_consent_home CHECK (((route = ((get_byte(uuid_send(consent_id), 10) * 256) + get_byte(uuid_send(consent_id), 11))) AND (route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11))) AND (route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11))) AND (route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11))))),
    CONSTRAINT protected_work_release_source_consent_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT protected_work_release_source_consent_state_check CHECK ((state = ANY (ARRAY['issued'::text, 'revoked'::text]))),
    CONSTRAINT protected_work_release_source_consent_binding UNIQUE (route, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id, body_language),
    CONSTRAINT protected_work_release_source_consent_pkey PRIMARY KEY (route, consent_id)
);

CREATE TABLE content.publication_frequency_shadow_coverage (
    route integer NOT NULL,
    bucket timestamp with time zone NOT NULL,
    reason text NOT NULL,
    count bigint NOT NULL,
    CONSTRAINT publication_frequency_shadow_coverage_count_check CHECK ((count > 0)),
    CONSTRAINT publication_frequency_shadow_coverage_reason_check CHECK ((reason = ANY (ARRAY['late'::text, 'future'::text, 'overflow'::text, 'backlog'::text]))),
    CONSTRAINT publication_frequency_shadow_coverage_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT publication_frequency_shadow_coverage_pkey PRIMARY KEY (route, bucket, reason)
);

CREATE TABLE content.publication_frequency_shadow_group (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    due_at timestamp with time zone,
    settled_at timestamp with time zone,
    gap_from timestamp with time zone,
    gap_until timestamp with time zone,
    blocked_until timestamp with time zone,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_frequency_shadow_group_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_shadow_group_check CHECK ((((gap_from IS NULL) AND (gap_until IS NULL)) OR ((gap_from IS NOT NULL) AND (gap_until IS NOT NULL) AND (gap_until > gap_from)))),
    CONSTRAINT publication_frequency_shadow_group_check1 CHECK (((blocked_until IS NULL) OR (due_at IS NULL))),
    CONSTRAINT publication_frequency_shadow_group_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT publication_frequency_shadow_group_pkey PRIMARY KEY (route, board_id, actor_key)
);

CREATE TABLE content.publication_frequency_shadow_locator (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    board_route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    write_until timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_frequency_shadow_locator_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_shadow_locator_board_route_check CHECK ((board_route BETWEEN 0 AND 65535)),
    CONSTRAINT publication_frequency_shadow_locator_check CHECK ((expires_at >= write_until)),
    CONSTRAINT publication_frequency_shadow_locator_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT publication_frequency_shadow_locator_pkey PRIMARY KEY (route, account_id, board_route, board_id, actor_key)
);

CREATE TABLE content.publication_frequency_shadow_observation (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    event_id uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint CONSTRAINT publication_frequency_shadow_observati_source_position_not_null NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_frequency_shadow_observation_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_shadow_observation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT publication_frequency_shadow_observation_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT publication_frequency_shadow_observation_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT publication_frequency_shadow_observation_pkey PRIMARY KEY (route, board_id, actor_key, post_id)
);

CREATE TABLE content.publication_frequency_shadow_result (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    terminal_minute timestamp with time zone NOT NULL,
    state text NOT NULL,
    event_id uuid,
    post_id uuid,
    thread_id uuid,
    revision_id uuid,
    recorded_at timestamp with time zone,
    baseline_signal boolean,
    compared_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_frequency_shadow_result_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_shadow_result_check CHECK ((((state = 'signal'::text) AND (event_id IS NOT NULL) AND (post_id IS NOT NULL) AND (thread_id IS NOT NULL) AND (revision_id IS NOT NULL) AND (recorded_at IS NOT NULL)) OR ((state <> 'signal'::text) AND (event_id IS NULL) AND (post_id IS NULL) AND (thread_id IS NULL) AND (revision_id IS NULL) AND (recorded_at IS NULL)))),
    CONSTRAINT publication_frequency_shadow_result_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT publication_frequency_shadow_result_state_check CHECK ((state = ANY (ARRAY['signal'::text, 'incomplete'::text, 'no_signal'::text]))),
    CONSTRAINT publication_frequency_shadow_result_pkey PRIMARY KEY (route, board_id, actor_key, terminal_minute)
);

CREATE TABLE content.publication_frequency_signal (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    signal_id uuid NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    detected_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    assessment jsonb,
    reviewed_at timestamp with time zone,
    CONSTRAINT publication_frequency_signal_assessment_check CHECK (((assessment IS NULL) OR (octet_length((assessment)::text) <= 2048))),
    CONSTRAINT publication_frequency_signal_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT publication_frequency_signal_pkey PRIMARY KEY (route, board_id, signal_id)
);

CREATE TABLE content.publication_frequency_window (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    post_ids uuid[] NOT NULL,
    CONSTRAINT publication_frequency_window_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_window_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT publication_frequency_window_post_ids_check CHECK ((cardinality(post_ids) BETWEEN 1 AND 6)),
    CONSTRAINT publication_frequency_window_pkey PRIMARY KEY (route, board_id, actor_key, starts_at)
);

CREATE TABLE content.publication_policy (
    route integer CONSTRAINT board_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_board_id_not_null NOT NULL,
    title text CONSTRAINT board_title_not_null NOT NULL,
    visibility text CONSTRAINT board_visibility_not_null NOT NULL,
    security_revision bigint CONSTRAINT board_security_revision_not_null NOT NULL,
    recorded_transaction_id uuid CONSTRAINT board_recorded_transaction_id_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() CONSTRAINT board_created_at_not_null NOT NULL,
    realm_id uuid,
    purpose text DEFAULT 'discussion'::text CONSTRAINT board_purpose_not_null NOT NULL,
    pin_revision bigint DEFAULT 0 CONSTRAINT board_pin_revision_not_null NOT NULL,
    classification_revision integer DEFAULT 0 NOT NULL,
    classification_fields jsonb DEFAULT '[]'::jsonb NOT NULL,
    status_since_revision integer CHECK (status_since_revision BETWEEN 1 AND classification_revision),
    answer_mode text DEFAULT 'off'::text NOT NULL,
    answer_revision integer DEFAULT 0 NOT NULL,
    CONSTRAINT board_answer_check CHECK (((answer_revision >= 0) AND (answer_mode = ANY (ARRAY['off'::text, 'questions'::text, 'discussions'::text])) AND ((purpose = 'discussion'::text) OR ((answer_mode = 'off'::text) AND (answer_revision = 0))))),
    CONSTRAINT board_classification_check CHECK (classification_revision >= 0 AND jsonb_typeof(classification_fields) = 'array' AND jsonb_array_length(classification_fields) <= 8 AND octet_length(classification_fields::text) <= 65536 AND ((realm_id IS NOT NULL AND purpose = 'discussion') OR (classification_revision = 0 AND classification_fields = '[]'::jsonb))),
    CONSTRAINT board_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT board_pin_revision_check CHECK ((pin_revision >= 0)),
    CONSTRAINT board_purpose_check CHECK ((purpose = ANY (ARRAY['discussion'::text, 'reviews'::text]))),
    CONSTRAINT board_realm_id_routed_check CHECK (((realm_id IS NULL) OR (((realm_id)::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'::text) AND (route = ((get_byte(uuid_send(realm_id), 10) * 256) + get_byte(uuid_send(realm_id), 11)))))),
    CONSTRAINT board_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT board_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT board_title_size CHECK ((char_length(title) BETWEEN 1 AND 1024)),
    CONSTRAINT board_visibility_check CHECK ((visibility = ANY (ARRAY['published'::text, 'draft'::text, 'protected'::text, 'taken_down'::text]))),
    CONSTRAINT publication_policy_active CHECK ((visibility = 'published'::text)),
    CONSTRAINT publication_policy_global_route CHECK (((realm_id IS NOT NULL) OR (route = 0))),
    CONSTRAINT board_pkey PRIMARY KEY (route, board_id),
    CONSTRAINT publication_policy_place_purpose UNIQUE NULLS NOT DISTINCT (route, realm_id, purpose)
);

CREATE TABLE content.publication_policy_thread (
    route integer CONSTRAINT board_thread_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_thread_board_id_not_null NOT NULL,
    thread_id uuid CONSTRAINT board_thread_thread_id_not_null NOT NULL,
    created_at timestamp with time zone CONSTRAINT board_thread_created_at_not_null NOT NULL,
    source_epoch integer CONSTRAINT board_thread_source_epoch_not_null NOT NULL,
    source_position bigint CONSTRAINT board_thread_source_position_not_null NOT NULL,
    source_revision_id uuid,
    last_activity_at timestamp with time zone DEFAULT transaction_timestamp() CONSTRAINT board_thread_last_activity_at_not_null NOT NULL,
    score integer DEFAULT 0 CONSTRAINT board_thread_score_not_null NOT NULL,
    active_rank double precision DEFAULT 0 CONSTRAINT board_thread_active_rank_not_null NOT NULL,
    rank_refreshed_at timestamp with time zone DEFAULT transaction_timestamp() CONSTRAINT board_thread_rank_refreshed_at_not_null NOT NULL,
    hot_rank double precision DEFAULT 0 CONSTRAINT board_thread_hot_rank_not_null NOT NULL,
    pin_slot smallint,
    published_at timestamp with time zone,
    question boolean DEFAULT false NOT NULL,
    CONSTRAINT board_thread_active_rank_finite CHECK (((active_rank >= (0)::double precision) AND (active_rank < 'Infinity'::double precision))),
    CONSTRAINT board_thread_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT board_thread_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT board_thread_hot_rank_finite CHECK (((hot_rank >= (0)::double precision) AND (hot_rank < 'Infinity'::double precision))),
    CONSTRAINT board_thread_last_activity_finite CHECK (isfinite(last_activity_at)),
    CONSTRAINT board_thread_pin_slot_check CHECK (((pin_slot IS NULL) OR (pin_slot BETWEEN 1 AND 5))),
    CONSTRAINT board_thread_rank_refreshed_finite CHECK (isfinite(rank_refreshed_at)),
    CONSTRAINT board_thread_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT board_thread_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT board_thread_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT publication_policy_thread_publication_finite CHECK (isfinite(published_at)),
    CONSTRAINT board_thread_pkey PRIMARY KEY (route, board_id, thread_id)
);

-- Managed discussion locators have no activity watermark, rank or pin.
CREATE TABLE content.publication_policy_classification (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL CHECK (isfinite(published_at)),
    classification_revision integer NOT NULL CHECK (classification_revision >= 0),
    CHECK (route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11))),
    PRIMARY KEY (route, board_id, thread_id)
);

-- Serialize completed directory changes at one board key. The high key never
-- recedes, including after withdrawal, so an older insertion always invalidates.
CREATE TABLE content.classification_generation (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    generation uuid NOT NULL DEFAULT gen_random_uuid(),
    continuation uuid NOT NULL,
    high_published_at timestamp with time zone NOT NULL,
    high_thread_id uuid NOT NULL,
    CHECK (route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11))),
    PRIMARY KEY (route, board_id)
);

CREATE TABLE content.classification_link_generation (
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    board_id uuid NOT NULL,
    original_id uuid NOT NULL,
    continuation uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    high_published_at timestamp with time zone NOT NULL,
    high_thread_id uuid NOT NULL,
    PRIMARY KEY (route, realm_id, board_id, original_id)
);

-- Source and destination can share a route. Their acknowledgements are independent.
CREATE TABLE content.classification_pending (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    source boolean NOT NULL,
    ticket uuid NOT NULL DEFAULT gen_random_uuid(),
    dirty boolean NOT NULL DEFAULT false,
    CHECK (route = ((get_byte(uuid_send(CASE WHEN source THEN thread_id ELSE board_id END), 10) * 256)
                     + get_byte(uuid_send(CASE WHEN source THEN thread_id ELSE board_id END), 11))),
    PRIMARY KEY (route, board_id, thread_id, source)
);

-- Local scheduler hints only. Losing a cursor repeats work without changing coverage.
-- The nil scope walks the database. Operator walks advance independently per board.
CREATE TABLE content.classification_sweep (
    scope uuid PRIMARY KEY,
    pass_id uuid NOT NULL DEFAULT gen_random_uuid(),
    after_thread uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    after_board uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    through_thread uuid
);

CREATE TABLE content.publication_policy_choice (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    choice_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_policy_choice_route_check CHECK (route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11))),
    CONSTRAINT publication_policy_choice_time_check CHECK (isfinite(published_at)),
    CONSTRAINT publication_policy_choice_pkey PRIMARY KEY (route, board_id, thread_id, choice_id)
);

CREATE TABLE content.publication_report_candidate (
    route integer CONSTRAINT board_report_candidate_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_report_candidate_board_id_not_null NOT NULL,
    target_kind text CONSTRAINT board_report_candidate_target_kind_not_null NOT NULL,
    target_id uuid CONSTRAINT board_report_candidate_target_id_not_null NOT NULL,
    report_route integer CONSTRAINT board_report_candidate_report_route_not_null NOT NULL,
    report_id uuid CONSTRAINT board_report_candidate_report_id_not_null NOT NULL,
    created_at timestamp with time zone CONSTRAINT board_report_candidate_created_at_not_null NOT NULL,
    CONSTRAINT board_report_candidate_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT board_report_candidate_check1 CHECK ((report_route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT board_report_candidate_report_route_check CHECK ((report_route BETWEEN 0 AND 65535)),
    CONSTRAINT board_report_candidate_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT board_report_candidate_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text]))),
    CONSTRAINT board_report_candidate_pkey PRIMARY KEY (route, board_id, report_id)
);

CREATE TABLE content.publication_slow_actor (
    route integer CONSTRAINT board_slow_actor_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_slow_actor_board_id_not_null NOT NULL,
    actor_key bytea CONSTRAINT board_slow_actor_actor_key_not_null NOT NULL,
    posted_at timestamp with time zone,
    next_episode bigint DEFAULT 0 CONSTRAINT board_slow_actor_next_episode_not_null NOT NULL,
    CONSTRAINT board_slow_actor_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT board_slow_actor_next_episode_check CHECK ((next_episode >= 0)),
    CONSTRAINT board_slow_actor_pkey PRIMARY KEY (route, board_id, actor_key)
);

CREATE TABLE content.publication_slow_mode (
    route integer CONSTRAINT board_slow_mode_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_slow_mode_board_id_not_null NOT NULL,
    interval_seconds integer CONSTRAINT board_slow_mode_interval_seconds_not_null NOT NULL,
    security_episode bigint DEFAULT 1 CONSTRAINT board_slow_mode_security_episode_not_null NOT NULL,
    in_flight_count integer DEFAULT 0 CONSTRAINT board_slow_mode_in_flight_count_not_null NOT NULL,
    CONSTRAINT board_slow_mode_in_flight_count_check CHECK ((in_flight_count >= 0)),
    CONSTRAINT board_slow_mode_interval_seconds_check CHECK ((interval_seconds BETWEEN 0 AND 86400)),
    CONSTRAINT board_slow_mode_security_episode_check CHECK ((security_episode > 0)),
    CONSTRAINT board_slow_mode_pkey PRIMARY KEY (route, board_id)
);

CREATE TABLE content.publication_slow_permit (
    route integer CONSTRAINT board_slow_permit_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_slow_permit_board_id_not_null NOT NULL,
    actor_key bytea CONSTRAINT board_slow_permit_actor_key_not_null NOT NULL,
    command_key bytea CONSTRAINT board_slow_permit_command_key_not_null NOT NULL,
    request_digest bytea CONSTRAINT board_slow_permit_request_digest_not_null NOT NULL,
    thread_route integer CONSTRAINT board_slow_permit_thread_route_not_null NOT NULL,
    command_kind text CONSTRAINT board_slow_permit_command_kind_not_null NOT NULL,
    generation bigint CONSTRAINT board_slow_permit_generation_not_null NOT NULL,
    security_episode bigint CONSTRAINT board_slow_permit_security_episode_not_null NOT NULL,
    interval_seconds integer CONSTRAINT board_slow_permit_interval_seconds_not_null NOT NULL,
    state text CONSTRAINT board_slow_permit_state_not_null NOT NULL,
    recovery_from_state text,
    created_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT board_slow_permit_created_at_not_null NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT board_slow_permit_updated_at_not_null NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT board_slow_permit_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT board_slow_permit_command_key_check CHECK ((octet_length(command_key) = 32)),
    CONSTRAINT board_slow_permit_command_kind_check CHECK ((command_kind = ANY (ARRAY['content.thread.create'::text, 'content.post.create'::text, 'content.post.revise'::text]))),
    CONSTRAINT board_slow_permit_generation_check CHECK ((generation > 0)),
    CONSTRAINT board_slow_permit_interval_seconds_check CHECK ((interval_seconds BETWEEN 0 AND 86400)),
    CONSTRAINT board_slow_permit_recovery_from_state_check CHECK ((recovery_from_state = ANY (ARRAY['reserved'::text, 'in_flight'::text]))),
    CONSTRAINT board_slow_permit_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT board_slow_permit_security_episode_check CHECK ((security_episode > 0)),
    CONSTRAINT board_slow_permit_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'in_flight'::text, 'reconciling'::text, 'complete'::text, 'cancelled'::text, 'pruning'::text]))),
    CONSTRAINT board_slow_permit_thread_route_check CHECK ((thread_route BETWEEN 0 AND 65535)),
    CONSTRAINT board_slow_permit_pkey PRIMARY KEY (route, board_id, actor_key, command_key)
);

CREATE TABLE content.publication_slow_ticket (
    route integer CONSTRAINT board_slow_ticket_route_not_null NOT NULL,
    command_key bytea CONSTRAINT board_slow_ticket_command_key_not_null NOT NULL,
    generation bigint CONSTRAINT board_slow_ticket_generation_not_null NOT NULL,
    board_route integer CONSTRAINT board_slow_ticket_board_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_slow_ticket_board_id_not_null NOT NULL,
    request_digest bytea CONSTRAINT board_slow_ticket_request_digest_not_null NOT NULL,
    command_kind text CONSTRAINT board_slow_ticket_command_kind_not_null NOT NULL,
    state text CONSTRAINT board_slow_ticket_state_not_null NOT NULL,
    target_post_id uuid,
    revision_id uuid,
    transaction_id uuid,
    posted_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT board_slow_ticket_updated_at_not_null NOT NULL,
    CONSTRAINT board_slow_ticket_board_route_check CHECK ((board_route BETWEEN 0 AND 65535)),
    CONSTRAINT board_slow_ticket_check CHECK (((state <> 'committed'::text) OR ((target_post_id IS NOT NULL) AND (revision_id IS NOT NULL) AND (transaction_id IS NOT NULL) AND (posted_at IS NOT NULL)))),
    CONSTRAINT board_slow_ticket_check1 CHECK (((state <> 'replayed'::text) OR ((target_post_id IS NOT NULL) AND (revision_id IS NOT NULL)))),
    CONSTRAINT board_slow_ticket_command_key_check CHECK ((octet_length(command_key) = 32)),
    CONSTRAINT board_slow_ticket_command_kind_check CHECK ((command_kind = ANY (ARRAY['content.thread.create'::text, 'content.post.create'::text, 'content.post.revise'::text]))),
    CONSTRAINT board_slow_ticket_generation_check CHECK ((generation > 0)),
    CONSTRAINT board_slow_ticket_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT board_slow_ticket_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT board_slow_ticket_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'committed'::text, 'replayed'::text, 'cancelled'::text]))),
    CONSTRAINT board_slow_ticket_pkey PRIMARY KEY (route, command_key)
);

CREATE TABLE content.publication_watch (
    route integer CONSTRAINT board_watch_route_not_null NOT NULL,
    watcher_account_id uuid CONSTRAINT board_watch_watcher_account_id_not_null NOT NULL,
    board_id uuid CONSTRAINT board_watch_board_id_not_null NOT NULL,
    watch_id uuid CONSTRAINT board_watch_watch_id_not_null NOT NULL,
    watching boolean CONSTRAINT board_watch_watching_not_null NOT NULL,
    choice_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT board_watch_choice_active CHECK ((watching OR cardinality(choice_ids) = 0) AND cardinality(choice_ids) <= 32 AND array_position(choice_ids, NULL::uuid) IS NULL),
    revision integer CONSTRAINT board_watch_revision_not_null NOT NULL,
    created_at timestamp with time zone CONSTRAINT board_watch_created_at_not_null NOT NULL,
    CONSTRAINT board_watch_check CHECK ((route = ((get_byte(uuid_send(watcher_account_id), 10) * 256) + get_byte(uuid_send(watcher_account_id), 11)))),
    CONSTRAINT board_watch_check1 CHECK ((route = ((get_byte(uuid_send(watch_id), 10) * 256) + get_byte(uuid_send(watch_id), 11)))),
    CONSTRAINT board_watch_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT board_watch_revision_check CHECK ((revision > 0)),
    CONSTRAINT board_watch_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT board_watch_pkey PRIMARY KEY (route, watcher_account_id, board_id),
    CONSTRAINT board_watch_route_watch_id_key UNIQUE (route, watch_id)
);

CREATE TABLE content.publication_watch_choice (
    route integer NOT NULL,
    watcher_account_id uuid NOT NULL,
    board_id uuid NOT NULL,
    choice_id uuid NOT NULL,
    watch_id uuid NOT NULL,
    enrolled_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_watch_choice_route_check CHECK (route = ((get_byte(uuid_send(watcher_account_id), 10) * 256) + get_byte(uuid_send(watcher_account_id), 11))),
    CONSTRAINT publication_watch_choice_watch_route_check CHECK (route = ((get_byte(uuid_send(watch_id), 10) * 256) + get_byte(uuid_send(watch_id), 11))),
    CONSTRAINT publication_watch_choice_enrolled_at_check CHECK (isfinite(enrolled_at)),
    CONSTRAINT publication_watch_choice_pkey PRIMARY KEY (route, watcher_account_id, board_id, choice_id)
);

CREATE TABLE content.publication_watch_notice_work (
    route integer CONSTRAINT board_watch_notice_work_route_not_null NOT NULL,
    post_id uuid CONSTRAINT board_watch_notice_work_post_id_not_null NOT NULL,
    board_id uuid CONSTRAINT board_watch_notice_work_board_id_not_null NOT NULL,
    thread_id uuid CONSTRAINT board_watch_notice_work_thread_id_not_null NOT NULL,
    source_epoch integer CONSTRAINT board_watch_notice_work_source_epoch_not_null NOT NULL,
    source_position bigint CONSTRAINT board_watch_notice_work_source_position_not_null NOT NULL,
    source_id uuid CONSTRAINT board_watch_notice_work_source_id_not_null NOT NULL,
    published_at timestamp with time zone CONSTRAINT board_watch_notice_work_published_at_not_null NOT NULL,
    cursor_created_at timestamp with time zone,
    cursor_watch_id uuid,
    view_cursor_time timestamp with time zone,
    view_cursor_id uuid,
    views_done boolean DEFAULT false NOT NULL,
    view_step bigint DEFAULT 0 NOT NULL CHECK (view_step >= 0),
    view_resume_id uuid,
    reply_before_at timestamp with time zone,
    reply_before_id uuid,
    reply_source text,
    CHECK (num_nonnulls(view_resume_id, reply_before_at, reply_before_id, reply_source) IN (0, 4)),
    CHECK ((view_cursor_time IS NULL) = (view_cursor_id IS NULL)),
    done boolean DEFAULT false CONSTRAINT board_watch_notice_work_done_not_null NOT NULL,
    CONSTRAINT board_watch_notice_work_check CHECK (((cursor_created_at IS NULL) = (cursor_watch_id IS NULL))),
    CONSTRAINT board_watch_notice_work_check1 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT board_watch_notice_work_check2 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT board_watch_notice_work_published_at_check CHECK (isfinite(published_at)),
    CONSTRAINT board_watch_notice_work_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT board_watch_notice_work_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT board_watch_notice_work_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT board_watch_notice_work_pkey PRIMARY KEY (route, source_id)
);

CREATE TABLE content.reaction (
    route integer NOT NULL,
    actor_account_id uuid NOT NULL,
    target_kind text NOT NULL,
    target_route integer NOT NULL,
    target_id uuid NOT NULL,
    kind text NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    is_vote boolean GENERATED ALWAYS AS ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text]))) STORED NOT NULL,
    audience text DEFAULT 'private'::text NOT NULL,
    CONSTRAINT reaction_audience_check CHECK ((audience = ANY (ARRAY['private'::text, 'public'::text]))),
    CONSTRAINT reaction_check CHECK ((route = ((get_byte(uuid_send(actor_account_id), 10) * 256) + get_byte(uuid_send(actor_account_id), 11)))),
    CONSTRAINT reaction_check1 CHECK ((target_route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT reaction_check2 CHECK (((audience = 'private'::text) OR (kind = ANY (ARRAY['like'::text, 'love'::text])))),
    CONSTRAINT reaction_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT reaction_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT reaction_target_kind_check CHECK ((target_kind = ANY (ARRAY['thread'::text, 'post'::text, 'subject'::text]))),
    CONSTRAINT reaction_target_route_check CHECK ((target_route BETWEEN 0 AND 65535)),
    CONSTRAINT reaction_pkey PRIMARY KEY (route, actor_account_id, target_id, is_vote)
);

CREATE TABLE content.reaction_contribution (
    route integer NOT NULL,
    target_id uuid NOT NULL,
    actor_account_id uuid NOT NULL,
    kind text,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    cleared_vote boolean DEFAULT false NOT NULL,
    is_vote boolean GENERATED ALWAYS AS (COALESCE((kind = ANY (ARRAY['upvote'::text, 'downvote'::text])), cleared_vote)) STORED NOT NULL,
    CONSTRAINT reaction_contribution_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT reaction_contribution_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT reaction_contribution_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT reaction_contribution_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT reaction_contribution_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT reaction_contribution_pkey PRIMARY KEY (route, target_id, actor_account_id, is_vote)
);

CREATE TABLE content.reaction_count (
    route integer NOT NULL,
    target_id uuid NOT NULL,
    source_partition integer NOT NULL,
    kind text NOT NULL,
    count integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT reaction_count_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT reaction_count_count_check CHECK ((count >= 0)),
    CONSTRAINT reaction_count_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT reaction_count_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT reaction_count_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT reaction_count_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT reaction_count_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT reaction_count_pkey PRIMARY KEY (route, target_id, source_partition, kind)
);

CREATE TABLE content.reaction_liked_version (
    route integer NOT NULL,
    actor_account_id uuid NOT NULL,
    version bigint NOT NULL,
    CONSTRAINT reaction_liked_version_check CHECK ((route = ((get_byte(uuid_send(actor_account_id), 10) * 256) + get_byte(uuid_send(actor_account_id), 11)))),
    CONSTRAINT reaction_liked_version_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT reaction_liked_version_version_check CHECK ((version > 0)),
    CONSTRAINT reaction_liked_version_pkey PRIMARY KEY (route, actor_account_id)
);

CREATE TABLE content.reaction_projection_baseline (
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT reaction_projection_baseline_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT reaction_projection_baseline_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT reaction_projection_baseline_source_position_check CHECK ((source_position >= 0)),
    CONSTRAINT reaction_projection_baseline_pkey PRIMARY KEY (source_partition)
);

CREATE TABLE content.reaction_total (
    route integer NOT NULL,
    target_id uuid NOT NULL,
    kind text NOT NULL,
    count integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT reaction_total_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT reaction_total_count_check CHECK ((count >= 0)),
    CONSTRAINT reaction_total_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT reaction_total_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT reaction_total_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT reaction_total_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT reaction_total_pkey PRIMARY KEY (route, target_id, kind)
);

CREATE TABLE content.realm_discovery_contribution (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    board_id uuid NOT NULL,
    realm_id uuid NOT NULL,
    realm_epoch bigint NOT NULL,
    creation_day date NOT NULL,
    created_at timestamp with time zone NOT NULL,
    source_version bigint DEFAULT 1 NOT NULL,
    contributing boolean DEFAULT true NOT NULL,
    CONSTRAINT realm_discovery_contribution_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT realm_discovery_contribution_check1 CHECK ((creation_day = ((created_at AT TIME ZONE 'UTC'::text))::date)),
    CONSTRAINT realm_discovery_contribution_realm_epoch_check CHECK ((realm_epoch > 0)),
    CONSTRAINT realm_discovery_contribution_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_discovery_contribution_source_version_check CHECK ((source_version > 0)),
    CONSTRAINT realm_discovery_contribution_pkey PRIMARY KEY (route, thread_id)
);

CREATE TABLE content.realm_discovery_operation (
    route integer NOT NULL,
    intent text NOT NULL,
    generation bigint NOT NULL,
    target_kind text NOT NULL,
    effect text NOT NULL,
    target_id uuid NOT NULL,
    native_version bigint NOT NULL,
    source_version bigint NOT NULL,
    thread_id uuid,
    board_id uuid NOT NULL,
    realm_id uuid NOT NULL,
    realm_epoch bigint NOT NULL,
    phase text DEFAULT 'prepared'::text NOT NULL,
    fence_generation bigint,
    preparation_transaction_id uuid NOT NULL,
    outcome_transaction_id uuid,
    projected boolean DEFAULT false NOT NULL,
    CONSTRAINT realm_discovery_operation_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT realm_discovery_operation_check1 CHECK (((phase <> 'ready'::text) OR (fence_generation IS NOT NULL))),
    CONSTRAINT realm_discovery_operation_check2 CHECK (((phase = ANY (ARRAY['applied'::text, 'aborted'::text])) = (outcome_transaction_id IS NOT NULL))),
    CONSTRAINT realm_discovery_operation_check3 CHECK (((NOT projected) OR (phase = ANY (ARRAY['applied'::text, 'aborted'::text])))),
    CONSTRAINT realm_discovery_operation_effect_check CHECK ((effect = ANY (ARRAY['retract'::text, 'restore'::text]))),
    CONSTRAINT realm_discovery_operation_generation_check CHECK ((generation > 0)),
    CONSTRAINT realm_discovery_operation_intent_check CHECK ((intent ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT realm_discovery_operation_native_version_check CHECK ((native_version > 0)),
    CONSTRAINT realm_discovery_operation_phase_check CHECK ((phase = ANY (ARRAY['prepared'::text, 'ready'::text, 'applied'::text, 'aborted'::text]))),
    CONSTRAINT realm_discovery_operation_realm_epoch_check CHECK ((realm_epoch > 0)),
    CONSTRAINT realm_discovery_operation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_discovery_operation_source_version_check CHECK ((source_version >= 0)),
    CONSTRAINT realm_discovery_operation_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text]))),
    CONSTRAINT realm_discovery_operation_pkey PRIMARY KEY (route, intent, generation)
);

CREATE TABLE content.realm_subject_candidate (
    route integer NOT NULL,
    thread_created_at timestamp with time zone NOT NULL CHECK (isfinite(thread_created_at)),
    thread_published_at timestamp with time zone CHECK (isfinite(thread_published_at)),
    realm_id uuid NOT NULL,
    original_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    opening_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    board_id uuid NOT NULL,
    kind text NOT NULL,
    terminal_id uuid,
    identity_epoch bigint,
    active boolean NOT NULL,
    live boolean NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    discussion_type text,
    CONSTRAINT realm_subject_candidate_check CHECK (((terminal_id IS NULL) = (identity_epoch IS NULL))),
    CONSTRAINT realm_subject_candidate_identity_epoch_check CHECK (((identity_epoch IS NULL) OR (identity_epoch >= 0))),
    CONSTRAINT realm_subject_candidate_kind_check CHECK ((kind = ANY (ARRAY['discussion'::text, 'review'::text]))),
    CONSTRAINT realm_subject_candidate_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT realm_subject_candidate_source_position_check CHECK ((source_position >= 0)),
    CONSTRAINT realm_subject_candidate_pkey PRIMARY KEY (route, realm_id, original_id, thread_id)
);

CREATE TABLE content.realm_subject_census (
    route integer NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    cut_epoch integer NOT NULL,
    cut_position bigint NOT NULL,
    upper_id uuid,
    after_id uuid,
    pending jsonb,
    ordinal integer DEFAULT 0 NOT NULL,
    exhausted boolean DEFAULT false NOT NULL,
    CONSTRAINT realm_subject_census_cut_epoch_check CHECK ((cut_epoch > 0)),
    CONSTRAINT realm_subject_census_cut_position_check CHECK ((cut_position >= 0)),
    CONSTRAINT realm_subject_census_ordinal_check CHECK ((ordinal BETWEEN 0 AND 128)),
    CONSTRAINT realm_subject_census_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_subject_census_pkey PRIMARY KEY (route)
);

CREATE TABLE content.realm_subject_pending (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    realm_id uuid NOT NULL,
    board_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    edited boolean NOT NULL,
    ticket uuid DEFAULT gen_random_uuid() NOT NULL,
    CHECK (route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11))),
    PRIMARY KEY (route, thread_id)
);

-- A local scheduling hint. Losing it repeats work but cannot retire a ticket.
CREATE TABLE content.realm_subject_repair (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    after_thread uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    through_thread uuid
);

CREATE TABLE content.realm_subject_generation (
    opening_changes uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    unresolved bigint DEFAULT 0 NOT NULL,
    CONSTRAINT realm_subject_generation_revision_check CHECK ((revision >= 0)),
    CONSTRAINT realm_subject_generation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_subject_generation_unresolved_check CHECK ((unresolved >= 0)),
    CONSTRAINT realm_subject_generation_pkey PRIMARY KEY (route, realm_id)
);

CREATE TABLE content.realm_subject_identity_work (
    route integer NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    event_id uuid NOT NULL,
    original_id uuid NOT NULL,
    after_route integer DEFAULT '-1'::integer NOT NULL,
    after_realm_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    after_thread_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT realm_subject_identity_work_after_route_check CHECK ((after_route BETWEEN '-1'::integer AND 65535)),
    CONSTRAINT realm_subject_identity_work_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_subject_identity_work_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT realm_subject_identity_work_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT realm_subject_identity_work_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT realm_subject_identity_work_pkey PRIMARY KEY (route, source_partition, source_epoch, source_position, event_id)
);

CREATE TABLE content.realm_subject_scope_event (
    route integer NOT NULL,
    scope_kind text NOT NULL,
    scope_id uuid NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    event_id uuid NOT NULL,
    CONSTRAINT realm_subject_scope_event_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_subject_scope_event_scope_kind_check CHECK ((scope_kind = ANY (ARRAY['realm'::text, 'realm-board-set'::text]))),
    CONSTRAINT realm_subject_scope_event_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT realm_subject_scope_event_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT realm_subject_scope_event_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT realm_subject_scope_event_pkey PRIMARY KEY (route, scope_kind, scope_id, source_partition, source_epoch, source_position, event_id)
);

CREATE TABLE content.realm_subject_scope_state (
    route integer NOT NULL,
    scope_kind text NOT NULL,
    scope_id uuid NOT NULL,
    generation bigint NOT NULL,
    CONSTRAINT realm_subject_scope_state_generation_check CHECK ((generation > 0)),
    CONSTRAINT realm_subject_scope_state_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_subject_scope_state_scope_kind_check CHECK ((scope_kind = ANY (ARRAY['realm'::text, 'realm-board-set'::text]))),
    CONSTRAINT realm_subject_scope_state_pkey PRIMARY KEY (route, scope_kind, scope_id)
);

CREATE TABLE content.realm_subject_sweep_state (
    singleton boolean DEFAULT true NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    next_route integer DEFAULT 0 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT realm_subject_sweep_state_check CHECK (((complete AND (next_route = 65536)) OR ((NOT complete) AND (next_route < 65536)))),
    CONSTRAINT realm_subject_sweep_state_next_route_check CHECK ((next_route BETWEEN 0 AND 65536)),
    CONSTRAINT realm_subject_sweep_state_singleton_check CHECK (singleton),
    CONSTRAINT realm_subject_sweep_state_pkey PRIMARY KEY (singleton)
);

CREATE TABLE content.realm_subject_thread_fence (
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT realm_subject_thread_fence_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT realm_subject_thread_fence_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT realm_subject_thread_fence_pkey PRIMARY KEY (route, realm_id, thread_id)
);

CREATE TABLE content.report (
    route integer NOT NULL,
    report_id uuid NOT NULL,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    revision_id uuid,
    reason text NOT NULL,
    evidence text,
    reporter_account_id uuid,
    created_at timestamp with time zone NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    recorded_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    outcome text,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    decision_id uuid,
    reporter_erased boolean DEFAULT false NOT NULL,
    resolver_erased boolean DEFAULT false NOT NULL,
    target_witness jsonb,
    rule_post_id uuid,
    rule_revision_id uuid,
    rule_block_id text,
    CONSTRAINT report_check CHECK ((route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT report_check1 CHECK (((octet_length(reason) + COALESCE(octet_length(evidence), 0)) <= 2097152)),
    CONSTRAINT report_check2 CHECK (
CASE
    WHEN (target_kind = 'manuscript'::text) THEN ((revision_id IS NOT NULL) AND (target_witness IS NOT NULL))
    ELSE ((revision_id IS NULL) OR (target_kind = ANY (ARRAY['thread'::text, 'post'::text])))
END),
    CONSTRAINT report_evidence_check CHECK ((char_length(evidence) <= 4096)),
    CONSTRAINT report_outcome_shape CHECK ((((outcome IS NULL) AND (resolved_at IS NULL) AND (resolved_by IS NULL) AND (decision_id IS NULL)) OR ((outcome IS NOT NULL) AND (resolved_at IS NOT NULL) AND (((outcome = 'actioned'::text) AND (((target_kind = 'subject'::text) AND (decision_id IS NULL)) OR ((target_kind <> 'subject'::text) AND (decision_id IS NOT NULL)))) OR ((outcome = 'dismissed'::text) AND (decision_id IS NULL) AND ((resolved_by IS NOT NULL) OR resolver_erased)) OR ((outcome = 'withdrawn'::text) AND (decision_id IS NULL) AND (resolved_by IS NULL) AND ((reporter_account_id IS NOT NULL) OR reporter_erased)))))),
    CONSTRAINT report_reason_check CHECK ((reason = ANY (ARRAY['off_topic'::text, 'inappropriate'::text, 'spam'::text, 'illegal'::text, 'other'::text, 'realm_rule'::text]))),
    CONSTRAINT report_rule_reference CHECK (
      (reason <> 'realm_rule' OR target_kind IN ('thread', 'post')) AND
      CASE WHEN reason = 'realm_rule' AND NOT reporter_erased THEN
        rule_post_id IS NOT NULL AND rule_revision_id IS NOT NULL AND rule_block_id IS NOT NULL AND
        char_length(rule_block_id) BETWEEN 1 AND 256
      ELSE
        rule_post_id IS NULL AND rule_revision_id IS NULL AND rule_block_id IS NULL
      END
    ),
    CONSTRAINT report_reporter_account_id_check CHECK (((reporter_account_id IS NULL) OR (reporter_account_id <> '00000000-0000-0000-0000-000000000000'::uuid))),
    CONSTRAINT report_reporter_erased_shape CHECK (((NOT reporter_erased) OR ((reporter_account_id IS NULL) AND (evidence IS NULL)))),
    CONSTRAINT report_required_evidence CHECK ((reporter_erased OR (reason <> ALL (ARRAY['illegal'::text, 'other'::text])) OR ((evidence IS NOT NULL) AND (char_length(evidence) > 0)))),
    CONSTRAINT report_resolver_erased_shape CHECK (((NOT resolver_erased) OR ((resolved_by IS NULL) AND (outcome IS NOT NULL) AND (outcome = ANY (ARRAY['actioned'::text, 'dismissed'::text]))))),
    CONSTRAINT report_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT report_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text, 'subject'::text, 'realm'::text, 'account'::text, 'manuscript'::text]))),
    CONSTRAINT report_witness_bytes CHECK (((target_witness IS NULL) OR (octet_length((target_witness)::text) <= 16384))),
    CONSTRAINT report_pkey PRIMARY KEY (route, report_id)
);

CREATE TABLE content.report_assignment (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    report_id uuid NOT NULL,
    revision bigint NOT NULL,
    active boolean NOT NULL,
    CONSTRAINT report_assignment_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT report_assignment_revision_check CHECK ((revision > 0)),
    CONSTRAINT report_assignment_pkey PRIMARY KEY (route, account_id, report_id)
);

CREATE TABLE content.report_locator_coverage (
    route integer NOT NULL,
    expected integer NOT NULL,
    installed integer DEFAULT 0 NOT NULL,
    CONSTRAINT report_locator_coverage_check CHECK ((installed BETWEEN 0 AND expected)),
    CONSTRAINT report_locator_coverage_expected_check CHECK ((expected BETWEEN 1 AND 4096)),
    CONSTRAINT report_locator_coverage_route_check CHECK ((route = 0)),
    CONSTRAINT report_locator_coverage_pkey PRIMARY KEY (route)
);

CREATE TABLE content.report_locator_cut (
    partition_no integer NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    expected bigint NOT NULL,
    applied bigint DEFAULT 0 NOT NULL,
    notified boolean DEFAULT false NOT NULL,
    CONSTRAINT report_locator_cut_check CHECK ((applied BETWEEN 0 AND expected)),
    CONSTRAINT report_locator_cut_check1 CHECK (((NOT notified) OR (applied = expected))),
    CONSTRAINT report_locator_cut_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT report_locator_cut_expected_check CHECK ((expected >= 0)),
    CONSTRAINT report_locator_cut_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT report_locator_cut_position_check CHECK (("position" >= 0)),
    CONSTRAINT report_locator_cut_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE content.report_locator_installed (
    route integer NOT NULL,
    source_partition integer NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    expected bigint NOT NULL,
    CONSTRAINT report_locator_installed_route_check CHECK ((route = 0)),
    CONSTRAINT report_locator_installed_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT report_locator_installed_pkey PRIMARY KEY (route, source_partition)
);

CREATE TABLE content.report_locator_pending (
    partition_no integer NOT NULL,
    report_id uuid NOT NULL,
    route integer NOT NULL,
    CONSTRAINT report_locator_pending_check CHECK ((partition_no = (route >> 4))),
    CONSTRAINT report_locator_pending_check1 CHECK ((route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT report_locator_pending_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT report_locator_pending_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT report_locator_pending_pkey PRIMARY KEY (partition_no, report_id)
);

CREATE TABLE content.report_outcome_delivery (
    route integer NOT NULL,
    recipient_id uuid NOT NULL,
    report_id uuid NOT NULL,
    CONSTRAINT report_outcome_delivery_check CHECK ((route = ((get_byte(uuid_send(recipient_id), 10) * 256) + get_byte(uuid_send(recipient_id), 11)))),
    CONSTRAINT report_outcome_delivery_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT report_outcome_delivery_pkey PRIMARY KEY (route, recipient_id, report_id)
);

CREATE TABLE content.report_outcome_work (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    after_at timestamp with time zone NOT NULL,
    after_id uuid NOT NULL,
    done boolean NOT NULL,
    continuation_id uuid,
    subject_id uuid,
    decided_at timestamp with time zone NOT NULL,
    CONSTRAINT report_outcome_work_check CHECK ((route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT report_outcome_work_continuation CHECK ((done = (continuation_id IS NULL))),
    CONSTRAINT report_outcome_work_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT report_outcome_work_pkey PRIMARY KEY (route, decision_id)
);

CREATE TABLE content.report_reporter (
    route integer NOT NULL,
    reporter_account_id uuid NOT NULL,
    report_route integer NOT NULL,
    report_id uuid NOT NULL,
    created_at timestamp with time zone,
    CONSTRAINT report_reporter_check CHECK ((route = ((get_byte(uuid_send(reporter_account_id), 10) * 256) + get_byte(uuid_send(reporter_account_id), 11)))),
    CONSTRAINT report_reporter_check1 CHECK ((report_route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT report_reporter_report_route_check CHECK ((report_route BETWEEN 0 AND 65535)),
    CONSTRAINT report_reporter_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT report_reporter_pkey PRIMARY KEY (route, reporter_account_id, report_id)
);

CREATE TABLE content.report_target (
    route integer NOT NULL,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    report_route integer NOT NULL,
    report_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    revision_id uuid,
    pending boolean DEFAULT true NOT NULL,
    CONSTRAINT report_target_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT report_target_check1 CHECK ((report_route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT report_target_report_route_check CHECK ((report_route BETWEEN 0 AND 65535)),
    CONSTRAINT report_target_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT report_target_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text, 'subject'::text, 'realm'::text, 'account'::text, 'manuscript'::text]))),
    CONSTRAINT report_target_pkey PRIMARY KEY (route, target_kind, target_id, report_route, report_id)
);

CREATE TABLE content.report_triage (
    route integer NOT NULL,
    report_id uuid NOT NULL,
    revision integer NOT NULL,
    actor_id uuid,
    actor_erased boolean DEFAULT false NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    assignee_id uuid,
    offered_to uuid,
    urgent boolean NOT NULL,
    note text,
    CONSTRAINT report_triage_actor CHECK ((((actor_id IS NULL) = actor_erased) AND ((NOT actor_erased) OR (note IS NULL)))),
    CONSTRAINT report_triage_check CHECK (((offered_to IS NULL) OR ((assignee_id IS NOT NULL) AND (assignee_id <> offered_to)))),
    CONSTRAINT report_triage_note_check CHECK (((char_length(btrim(note)) >= 1) AND (char_length(btrim(note)) <= 1000))),
    CONSTRAINT report_triage_revision_check CHECK ((revision > 0)),
    CONSTRAINT report_triage_pkey PRIMARY KEY (route, report_id, revision)
);

CREATE TABLE content.review_census_contribution (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    generation uuid NOT NULL,
    source_version text NOT NULL,
    eligible boolean NOT NULL,
    CONSTRAINT review_census_contribution_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT review_census_contribution_pkey PRIMARY KEY (route, thread_id)
);

CREATE TABLE content.review_census_episode (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    source_version text NOT NULL,
    board_id uuid,
    realm_id uuid,
    subject_id uuid,
    opening_id uuid,
    revision_id uuid,
    eligible boolean NOT NULL,
    CONSTRAINT review_census_episode_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT review_census_episode_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT review_census_episode_source_version_check CHECK ((source_version ~ '^rv1_[A-Za-z0-9_-]{43}$'::text)),
    CONSTRAINT review_census_episode_pkey PRIMARY KEY (route, thread_id, source_version)
);

CREATE TABLE content.review_census_installation (
    route integer NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    after_route integer,
    after_id uuid,
    after_token text,
    cut jsonb,
    exhausted boolean DEFAULT false NOT NULL,
    observed_public bigint DEFAULT 0 NOT NULL,
    examined bigint DEFAULT 0 NOT NULL,
    CONSTRAINT review_census_installation_after_token_check CHECK ((octet_length(after_token) <= 65536)),
    CONSTRAINT review_census_installation_check CHECK ((((after_route IS NULL) = (after_id IS NULL)) AND ((after_id IS NULL) = (after_token IS NULL)))),
    CONSTRAINT review_census_installation_check1 CHECK (((after_route IS NULL) OR ((after_route / 16) = (route / 16)))),
    CONSTRAINT review_census_installation_check2 CHECK (((NOT exhausted) OR ((cut IS NOT NULL) AND (after_id IS NULL)))),
    CONSTRAINT review_census_installation_cut_check CHECK (((cut IS NULL) OR ((jsonb_typeof(cut) = 'object'::text) AND (jsonb_typeof((cut -> 'homes'::text)) = 'array'::text) AND ((jsonb_array_length((cut -> 'homes'::text)) >= 1) AND (jsonb_array_length((cut -> 'homes'::text)) <= 256))))),
    CONSTRAINT review_census_installation_examined_check CHECK ((examined >= 0)),
    CONSTRAINT review_census_installation_observed_public_check CHECK ((observed_public >= 0)),
    CONSTRAINT review_census_installation_revision_check CHECK ((revision > 0)),
    CONSTRAINT review_census_installation_route_check CHECK (((route BETWEEN 0 AND 65535) AND ((route % 16) = 0))),
    CONSTRAINT review_census_installation_pkey PRIMARY KEY (route)
);

CREATE TABLE content.review_census_source_frontier (
    route integer NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    CONSTRAINT review_census_source_frontier_revision_check CHECK ((revision >= 0)),
    CONSTRAINT review_census_source_frontier_route_check CHECK (((route BETWEEN 0 AND 65535) AND ((route % 16) = 0))),
    CONSTRAINT review_census_source_frontier_pkey PRIMARY KEY (route)
);

CREATE TABLE content.review_discovery_change (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    partition_no integer NOT NULL,
    "position" bigint NOT NULL,
    origin jsonb NOT NULL,
    origin_id uuid NOT NULL,
    CONSTRAINT review_discovery_change_check CHECK ((partition_no = (route / 16))),
    CONSTRAINT review_discovery_change_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT review_discovery_change_check2 CHECK (((origin ->> 'id'::text) = (origin_id)::text)),
    CONSTRAINT review_discovery_change_position_check CHECK (("position" > 0)),
    CONSTRAINT review_discovery_change_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT review_discovery_change_partition_no_position_key UNIQUE (partition_no, "position"),
    CONSTRAINT review_discovery_change_pkey PRIMARY KEY (route, thread_id, origin_id)
);

CREATE TABLE content.review_discovery_dependency (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    gate_kind text NOT NULL,
    gate_key uuid NOT NULL,
    CONSTRAINT review_discovery_dependency_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT review_discovery_dependency_gate_kind_check CHECK ((gate_kind = ANY (ARRAY['thread'::text, 'post'::text, 'board'::text, 'subject'::text, 'account'::text, 'realm'::text, 'context'::text]))),
    CONSTRAINT review_discovery_dependency_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT review_discovery_dependency_pkey PRIMARY KEY (route, thread_id, gate_kind, gate_key)
);

CREATE TABLE content.review_discovery_frontier (
    route integer NOT NULL,
    "position" bigint DEFAULT 0 NOT NULL,
    CONSTRAINT review_discovery_frontier_position_check CHECK (("position" >= 0)),
    CONSTRAINT review_discovery_frontier_route_check CHECK (((route BETWEEN 0 AND 65535) AND ((route % 16) = 0))),
    CONSTRAINT review_discovery_frontier_pkey PRIMARY KEY (route)
);

CREATE TABLE content.review_discovery_work (
    route integer NOT NULL,
    id uuid NOT NULL,
    origin jsonb NOT NULL,
    scopes jsonb NOT NULL,
    scope_no integer DEFAULT 0 NOT NULL,
    after_route integer DEFAULT '-1'::integer NOT NULL,
    after_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    source_subject uuid,
    after_subject uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT review_discovery_work_after_route_check CHECK ((after_route BETWEEN '-1'::integer AND 65535)),
    CONSTRAINT review_discovery_work_route_check CHECK (((route BETWEEN 0 AND 65535) AND ((route % 16) = 0))),
    CONSTRAINT review_discovery_work_scope_no_check CHECK ((scope_no BETWEEN 0 AND 8)),
    CONSTRAINT review_discovery_work_scopes_check CHECK (((jsonb_typeof(scopes) = 'array'::text) AND (jsonb_array_length(scopes) BETWEEN 1 AND 8))),
    CONSTRAINT review_discovery_work_version_check CHECK ((version > 0)),
    CONSTRAINT review_discovery_work_pkey PRIMARY KEY (route, id)
);

CREATE TABLE content.review_question_locator (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    thread_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    question_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    CHECK (route = get_byte(uuid_send(thread_id),10)*256 + get_byte(uuid_send(thread_id),11)),
    PRIMARY KEY (route, thread_id, question_id)
);

CREATE INDEX review_question_locator_subject ON content.review_question_locator
    (subject_id, question_id, route, thread_id) INCLUDE (revision_id);

CREATE TABLE content.revision (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body bytea,
    translations jsonb,
    translation_body bytea,
    fic jsonb,
    interactive_presentation jsonb,
    CONSTRAINT revision_interactive_available CHECK (interactive_presentation IS NULL OR
      (availability = 'available' AND fic IS NULL AND jsonb_typeof(interactive_presentation) = 'object'
        AND octet_length(interactive_presentation::text) <= 512)),
    CONSTRAINT revision_fic_available CHECK (fic IS NULL OR (availability = 'available' AND octet_length(fic::text) <= 32768)),
    body_sha256 bytea,
    search_text text,
    licence text NOT NULL,
    subject_ids uuid[] NOT NULL,
    board_id uuid NOT NULL,
    availability text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    recorded_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    media_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    review_tag_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    platform_review_tag_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    vote_citation jsonb,
    CONSTRAINT revision_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT revision_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT revision_body_sha256_matches CHECK ((NOT (body_sha256 IS DISTINCT FROM sha256(body)))),
    CONSTRAINT revision_body_size_limit CHECK ((octet_length(body) <= 2097152)),
    CONSTRAINT revision_check CHECK (((availability <> 'erased'::text) OR ((translations IS NULL) AND (translation_body IS NULL)))),
    CONSTRAINT revision_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT revision_check2 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT revision_check3 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT revision_check4 CHECK ((((availability = 'erased'::text) AND (body IS NULL) AND (search_text IS NULL)) OR ((availability = 'available'::text) AND (body IS NOT NULL) AND (search_text IS NOT NULL)))),
    CONSTRAINT revision_licence_size CHECK (((char_length(licence) BETWEEN 1 AND 128) AND ((licence ~ '^[A-Za-z0-9.+-]+$'::text) OR (licence ~ '^LicenseRef-[A-Za-z0-9.-]+$'::text)))),
    CONSTRAINT revision_media_ids_limit CHECK ((cardinality(media_ids) <= 32)),
    CONSTRAINT revision_media_routes_check CHECK (content.media_routes_match(route, media_ids)),
    CONSTRAINT revision_review_tags_limit CHECK (((cardinality(review_tag_ids) <= 5) AND (cardinality(platform_review_tag_ids) <= 5))),
    CONSTRAINT revision_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT revision_subject_ids_limit CHECK ((cardinality(subject_ids) <= 128)),
    CONSTRAINT revision_vote_citation_check CHECK (content.valid_review_citations(vote_citation)),
    CONSTRAINT revision_pkey PRIMARY KEY (route, revision_id),
    CONSTRAINT revision_route_thread_id_post_id_revision_id_key UNIQUE (route, thread_id, post_id, revision_id)
)
WITH (fillfactor='50');
ALTER TABLE ONLY content.revision ALTER COLUMN body SET COMPRESSION lz4;
ALTER TABLE ONLY content.revision ALTER COLUMN translation_body SET COMPRESSION lz4;

CREATE TABLE content.revision_disclosure (
    route integer NOT NULL,
    disclosure_id uuid NOT NULL,
    operation_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    licence text NOT NULL,
    catalogue_id uuid NOT NULL,
    catalogue_route integer NOT NULL,
    source_post_transaction_id uuid NOT NULL,
    source_thread_transaction_id uuid NOT NULL,
    source_post_security_revision bigint NOT NULL,
    source_thread_security_revision bigint NOT NULL,
    issuer_account_id uuid NOT NULL,
    issued_transaction_id uuid NOT NULL,
    issued_at timestamp with time zone NOT NULL,
    audience_kind text NOT NULL,
    policy_version text NOT NULL,
    actor_client_id text NOT NULL,
    actor_scopes text[] NOT NULL,
    actor_requested_by text,
    actor_authn_epoch bigint NOT NULL,
    original_minimum_authn_epoch text NOT NULL,
    original_operator_account_id uuid,
    original_delegation_transaction_id uuid,
    original_delegation_issued_valid text,
    source_digest text NOT NULL,
    creation_idempotency_key text NOT NULL,
    creation_request_digest text NOT NULL,
    revoked_at timestamp with time zone,
    revocation_transaction_id uuid,
    revoker_account_id uuid,
    CONSTRAINT revision_disclosure_actor_authn_epoch_check CHECK ((actor_authn_epoch > 0)),
    CONSTRAINT revision_disclosure_actor_client_id_check CHECK (((octet_length(actor_client_id) BETWEEN 1 AND 1024) AND ((actor_client_id COLLATE "C") !~ '[^!-~]'::text))),
    CONSTRAINT revision_disclosure_actor_scopes_check CHECK (content.operation_scopes_valid(actor_scopes)),
    CONSTRAINT revision_disclosure_audience_kind_check CHECK ((audience_kind = 'book-publication'::text)),
    CONSTRAINT revision_disclosure_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT revision_disclosure_catalogue_route_check CHECK ((catalogue_route BETWEEN 0 AND 65535)),
    CONSTRAINT revision_disclosure_check CHECK (((revoked_at IS NULL) OR (isfinite(revoked_at) AND (revoked_at >= issued_at)))),
    CONSTRAINT revision_disclosure_check1 CHECK ((route = ((get_byte(uuid_send(disclosure_id), 10) * 256) + get_byte(uuid_send(disclosure_id), 11)))),
    CONSTRAINT revision_disclosure_check10 CHECK ((catalogue_route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT revision_disclosure_check11 CHECK ((((actor_requested_by IS NULL) AND (original_delegation_transaction_id IS NULL) AND (original_delegation_issued_valid IS NULL)) OR ((actor_requested_by IS NOT NULL) AND (original_delegation_transaction_id IS NOT NULL) AND (original_delegation_issued_valid IS NOT NULL) AND (char_length(actor_requested_by) <= 128) AND (actor_requested_by ~ '^urn:rezics:request:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'::text)))),
    CONSTRAINT revision_disclosure_check12 CHECK ((((revoked_at IS NULL) = (revocation_transaction_id IS NULL)) AND ((revoked_at IS NULL) = (revoker_account_id IS NULL)))),
    CONSTRAINT revision_disclosure_check2 CHECK ((route = ((get_byte(uuid_send(operation_id), 10) * 256) + get_byte(uuid_send(operation_id), 11)))),
    CONSTRAINT revision_disclosure_check3 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT revision_disclosure_check4 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT revision_disclosure_check5 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT revision_disclosure_creation_idempotency_key_check CHECK ((creation_idempotency_key ~ '^[!-~]{1,255}$'::text)),
    CONSTRAINT revision_disclosure_creation_request_digest_check CHECK ((creation_request_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT revision_disclosure_issued_at_check CHECK (isfinite(issued_at)),
    CONSTRAINT revision_disclosure_licence_check CHECK ((char_length(licence) BETWEEN 1 AND 128)),
    CONSTRAINT revision_disclosure_original_delegation_issued_valid_check CHECK (((original_delegation_issued_valid IS NULL) OR (char_length(original_delegation_issued_valid) BETWEEN 1 AND 256))),
    CONSTRAINT revision_disclosure_original_delegation_transaction_id_check CHECK (((original_delegation_transaction_id IS NULL) OR content.operation_routable_uuid(original_delegation_transaction_id))),
    CONSTRAINT revision_disclosure_original_minimum_authn_epoch_check CHECK ((original_minimum_authn_epoch ~ '^[1-9][0-9]{0,18}$'::text)),
    CONSTRAINT revision_disclosure_original_operator_account_id_check CHECK (((original_operator_account_id IS NULL) OR content.operation_routable_uuid(original_operator_account_id))),
    CONSTRAINT revision_disclosure_policy_version_check CHECK ((policy_version ~ '^[1-9][0-9]{0,8}$'::text)),
    CONSTRAINT revision_disclosure_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT revision_disclosure_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT revision_disclosure_source_post_security_revision_check CHECK ((source_post_security_revision > 0)),
    CONSTRAINT revision_disclosure_source_thread_security_revision_check CHECK ((source_thread_security_revision > 0)),
    CONSTRAINT revision_disclosure_pkey PRIMARY KEY (route, disclosure_id),
    CONSTRAINT revision_disclosure_route_operation_id_key UNIQUE (route, operation_id)
);

COMMENT ON TABLE content.revision_disclosure IS 'Exact Book-scoped source consent for one private opening revision. Consent does not grant read.';

CREATE TABLE content.source_fences (
    route integer NOT NULL,
    source text NOT NULL COLLATE pg_catalog."C",
    external_id text NOT NULL COLLATE pg_catalog."C",
    field_group text NOT NULL COLLATE pg_catalog."C",
    taken_down boolean NOT NULL,
    security_revision bigint NOT NULL,
    taken_down_at timestamp with time zone,
    takedown_id uuid,
    CONSTRAINT source_fences_external_id_check CHECK (((octet_length(external_id) BETWEEN 1 AND 1024) AND (external_id !~ '[\u0001-\u001f\u007f-\u009f]'::text))),
    CONSTRAINT source_fences_field_group_check CHECK ((field_group = ANY (ARRAY['facts'::text, 'summary'::text, 'cover'::text]))),
    CONSTRAINT source_fences_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT source_fences_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT source_fences_source_check CHECK ((source ~ '^[a-z][a-z0-9_-]{0,31}$'::text)),
    CONSTRAINT source_fences_pkey PRIMARY KEY (route, source, external_id, field_group)
);

CREATE TABLE content.subject_reactor (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    actor_account_id uuid NOT NULL,
    kind text NOT NULL,
    is_vote boolean GENERATED ALWAYS AS ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text]))) STORED NOT NULL,
    CONSTRAINT subject_reactor_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT subject_reactor_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT subject_reactor_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_reactor_pkey PRIMARY KEY (route, subject_id, actor_account_id, is_vote)
);

CREATE TABLE content.subject_report_action (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    security_revision bigint NOT NULL,
    action_id uuid NOT NULL,
    decided_at timestamp with time zone NOT NULL,
    CONSTRAINT subject_report_action_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT subject_report_action_check1 CHECK ((route = ((get_byte(uuid_send(action_id), 10) * 256) + get_byte(uuid_send(action_id), 11)))),
    CONSTRAINT subject_report_action_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_report_action_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT subject_report_action_pkey PRIMARY KEY (route, subject_id)
);

CREATE TABLE content.subject_review_summary (
    route integer NOT NULL,
    place_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    selection_id uuid NOT NULL,
    post_id uuid,
    CONSTRAINT subject_review_summary_check CHECK ((route = ((get_byte(uuid_send(place_id), 10) * 256) + get_byte(uuid_send(place_id), 11)))),
    CONSTRAINT subject_review_summary_check1 CHECK ((route = ((get_byte(uuid_send(selection_id), 10) * 256) + get_byte(uuid_send(selection_id), 11)))),
    CONSTRAINT subject_review_summary_pkey PRIMARY KEY (route, place_id, subject_id)
);

CREATE TABLE content.subject_thread (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    thread_route integer NOT NULL,
    thread_id uuid NOT NULL,
    place_id uuid NOT NULL,
    kind text NOT NULL,
    last_activity_at timestamp with time zone NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    published_at timestamp with time zone,
    question boolean DEFAULT false NOT NULL,
    CONSTRAINT subject_thread_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT subject_thread_kind_check CHECK ((kind = ANY (ARRAY['discussion'::text, 'review'::text, 'comment'::text]))),
    CONSTRAINT subject_thread_last_activity_finite CHECK (isfinite(last_activity_at)),
    CONSTRAINT subject_thread_publication_finite CHECK (isfinite(published_at)),
    CONSTRAINT subject_thread_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_thread_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT subject_thread_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT subject_thread_thread_route_check CHECK ((thread_route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT subject_thread_thread_route_range_check CHECK ((thread_route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_thread_pkey PRIMARY KEY (route, subject_id, thread_id)
);

CREATE TABLE content.thread (
    interactive_pilot boolean DEFAULT false NOT NULL,
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    author_account_id uuid NOT NULL,
    board_id uuid NOT NULL,
    title text,
    visibility text NOT NULL,
    security_revision bigint NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    first_post_id uuid,
    availability text DEFAULT 'available'::text NOT NULL,
    kind text DEFAULT 'discussion'::text NOT NULL,
    review_subject_id uuid,
    review_live boolean DEFAULT true NOT NULL,
    reply_lock_version uuid,
    reply_lock_reason text,
    answer_selection_id uuid,
    status_selection_id uuid,
    status_since_revision integer CHECK (status_since_revision > 0),
    status_choice_id uuid,
    CONSTRAINT thread_status_selection_check CHECK (
      (status_selection_id IS NULL AND status_since_revision IS NULL AND status_choice_id IS NULL) OR
      (status_selection_id IS NOT NULL AND status_since_revision IS NOT NULL AND kind = 'discussion')
    ),
    accepted_answer_post_id uuid,
    accepted_answer_revision_id uuid,
    discussion_subject_id uuid,
    publication_place_id uuid NOT NULL,
    question boolean DEFAULT false NOT NULL,
    video_comment boolean DEFAULT false NOT NULL,
    published_at timestamp with time zone,
    classification_choices uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    classification_revision integer DEFAULT 0 NOT NULL,
    classification_opening uuid,
    publication_choices uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    publication_revision_id uuid,
    -- Edges from original choices to parents and fields, at most 64 pairs of UUIDs per decision.
    publication_lineage jsonb DEFAULT '{}'::jsonb NOT NULL CHECK (jsonb_typeof(publication_lineage) = 'object' AND octet_length(publication_lineage::text) <= 5120),
    approval_lineage jsonb DEFAULT '{}'::jsonb NOT NULL CHECK (jsonb_typeof(approval_lineage) = 'object' AND octet_length(approval_lineage::text) <= 5120),
    approval_revisions jsonb DEFAULT '{}'::jsonb NOT NULL CHECK (jsonb_typeof(approval_revisions) = 'object' AND octet_length(approval_revisions::text) <= 2048),
    publication_title_unchanged boolean DEFAULT true NOT NULL,
    CONSTRAINT thread_publication_choices_check CHECK (cardinality(publication_choices) <= 32 AND array_position(publication_choices, NULL) IS NULL AND publication_choices <@ classification_choices),
    CONSTRAINT thread_classification_check CHECK (classification_revision >= 0 AND cardinality(classification_choices) <= 32 AND array_position(classification_choices, NULL) IS NULL AND ((kind = 'discussion' AND classification_revision > 0) OR (classification_revision = 0 AND classification_choices = '{}'::uuid[] AND classification_opening IS NULL))),
    CONSTRAINT thread_accepted_answer_check CHECK ((((accepted_answer_post_id IS NULL) AND (accepted_answer_revision_id IS NULL)) OR ((answer_selection_id IS NOT NULL) AND (kind = 'discussion'::text) AND (accepted_answer_post_id IS NOT NULL) AND (accepted_answer_revision_id IS NOT NULL) AND (first_post_id IS NOT NULL) AND (accepted_answer_post_id <> first_post_id)))),
    CONSTRAINT thread_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT thread_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT thread_discussion_subject_check CHECK (((discussion_subject_id IS NULL) OR (kind = 'discussion'::text))),
    CONSTRAINT thread_kind_check CHECK ((kind = ANY (ARRAY['discussion'::text, 'review'::text]))),
    CONSTRAINT thread_published_at_finite CHECK (isfinite(published_at)),
    CONSTRAINT thread_question_check CHECK (((NOT question) OR ((kind = 'discussion'::text) AND (discussion_subject_id IS NOT NULL)))),
    CONSTRAINT thread_reply_lock_check CHECK ((((reply_lock_version IS NULL) AND (reply_lock_reason IS NULL)) OR ((kind = 'discussion'::text) AND (reply_lock_version IS NOT NULL) AND ((reply_lock_reason IS NULL) OR (reply_lock_reason = ANY (ARRAY['off_topic'::text, 'safety'::text, 'concluded'::text])))))),
    CONSTRAINT thread_review_route_check CHECK (((kind <> 'review'::text) OR (route = ((get_byte(uuid_send(author_account_id), 10) * 256) + get_byte(uuid_send(author_account_id), 11))))),
    CONSTRAINT thread_review_subject_check CHECK ((((kind = 'review'::text) AND (review_subject_id IS NOT NULL)) OR ((kind = 'discussion'::text) AND (review_subject_id IS NULL)))),
    CONSTRAINT thread_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT thread_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT thread_interactive_pilot_check CHECK (NOT interactive_pilot OR (
      kind = 'discussion' AND NOT question AND NOT video_comment
    )),
    CONSTRAINT thread_title_size CHECK (((title IS NULL) OR (char_length(title) BETWEEN 1 AND 1024))),
    CONSTRAINT thread_video_comment_check CHECK (NOT video_comment OR (
      kind = 'discussion' AND NOT question AND title IS NULL AND discussion_subject_id IS NOT NULL
      AND visibility IN ('published', 'taken_down')
    )),
    CONSTRAINT thread_visibility_check CHECK ((visibility = ANY (ARRAY['published'::text, 'draft'::text, 'protected'::text, 'taken_down'::text]))),
    CONSTRAINT thread_pkey PRIMARY KEY (route, thread_id)
);

CREATE TABLE content.thread_read_frontier (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    include_post boolean NOT NULL,
    version uuid NOT NULL,
    CONSTRAINT thread_read_frontier_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT thread_read_frontier_post_route_check CHECK ((SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(post_id) FROM 11 FOR 2))),
    deletion_id uuid,
    CONSTRAINT thread_read_frontier_pkey PRIMARY KEY (route, account_id, version)
);
CREATE UNIQUE INDEX thread_read_frontier_active ON content.thread_read_frontier (route, account_id, thread_id)
    WHERE deletion_id IS NULL;

CREATE TABLE content.thread_reading_position (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    CONSTRAINT thread_reading_position_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT thread_reading_position_post_route_check CHECK ((SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(post_id) FROM 11 FOR 2))),
    row_id uuid NOT NULL DEFAULT gen_random_uuid(),
    deletion_id uuid,
    CONSTRAINT thread_reading_position_pkey PRIMARY KEY (route, account_id, row_id)
);
CREATE UNIQUE INDEX thread_reading_position_active ON content.thread_reading_position (route, account_id, thread_id)
    WHERE deletion_id IS NULL;

CREATE TABLE content.thread_watch (
    route integer NOT NULL,
    watch_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    watcher_account_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT thread_watch_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT thread_watch_id_route_check CHECK ((route = ((get_byte(uuid_send(watch_id), 10) * 256) + get_byte(uuid_send(watch_id), 11)))),
    CONSTRAINT thread_watch_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT thread_watch_watcher_route_check CHECK ((route = ((get_byte(uuid_send(watcher_account_id), 10) * 256) + get_byte(uuid_send(watcher_account_id), 11)))),
    CONSTRAINT thread_watch_identity_key UNIQUE (route, thread_id, watcher_account_id),
    CONSTRAINT thread_watch_pkey PRIMARY KEY (route, watch_id)
);

CREATE TABLE content.thread_watch_notice_work (
    route integer NOT NULL,
    source_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    cursor_created_at timestamp with time zone,
    cursor_route integer,
    cursor_watch_id uuid,
    done boolean DEFAULT false NOT NULL,
    CONSTRAINT thread_watch_notice_work_cursor_check CHECK ((((cursor_created_at IS NULL) = (cursor_route IS NULL)) AND ((cursor_route IS NULL) = (cursor_watch_id IS NULL)))),
    CONSTRAINT thread_watch_notice_work_cursor_route_check CHECK (((cursor_route IS NULL) OR (cursor_route BETWEEN 0 AND 65535))),
    CONSTRAINT thread_watch_notice_work_cursor_watch_route_check CHECK (((cursor_watch_id IS NULL) OR (cursor_route = ((get_byte(uuid_send(cursor_watch_id), 10) * 256) + get_byte(uuid_send(cursor_watch_id), 11))))),
    CONSTRAINT thread_watch_notice_work_source_route_check CHECK ((route = ((get_byte(uuid_send(source_id), 10) * 256) + get_byte(uuid_send(source_id), 11)))),
    CONSTRAINT thread_watch_notice_work_published_at_check CHECK (isfinite(published_at)),
    CONSTRAINT thread_watch_notice_work_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT thread_watch_notice_work_thread_route_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT thread_watch_notice_work_pkey PRIMARY KEY (route, source_id)
);

ALTER TABLE content.media
    ADD CONSTRAINT media_image_display_metadata_check CHECK (((purpose <> 'cover'::text) OR (state <> 'available'::text) OR ((width IS NOT NULL) AND (width > 0) AND (height IS NOT NULL) AND (height > 0) AND (thumbhash IS NOT NULL) AND (octet_length(thumbhash) <= 32) AND (average_color IS NOT NULL) AND (average_color ~ '^#[0-9a-f]{6}$'::text)))) NOT VALID;

-- Indexes
CREATE UNIQUE INDEX account_erasure_job ON content.account_erasure_progress (job_id);

CREATE INDEX author_item_draft_page_idx ON content.author_item (route, author_account_id, created_at DESC, item_id) INCLUDE (thread_id, draft_revision_id, draft_language) WHERE ((item_kind = 'post'::text) AND (draft_state = 'draft'::text));

CREATE INDEX author_item_hosted_page_idx ON content.author_item (route, author_account_id, created_at DESC, item_id) INCLUDE (thread_id) WHERE ((item_kind = 'post'::text) AND hosted_catalogue AND (route <> ((get_byte(uuid_send(item_id), 10) * 256) + get_byte(uuid_send(item_id), 11))));

CREATE INDEX author_item_page_idx ON content.author_item (route, author_account_id, item_kind, thread_kind, created_at DESC, item_id);

CREATE INDEX author_item_post_page_idx ON content.author_item (route, author_account_id, created_at DESC, item_id) WHERE (item_kind = 'post'::text);

CREATE INDEX benchmark_author ON content.benchmark_entry (author_id, version_id, id);

CREATE INDEX benchmark_model ON content.benchmark_entry (release_id, version_id DESC, id DESC) WHERE ((state = 'ready'::text) AND (opponent_id IS NULL));

CREATE INDEX benchmark_owner ON content.benchmark_version (owner_id, id DESC);

CREATE INDEX benchmark_public ON content.benchmark_version (id DESC) WHERE public AND deleted_at IS NULL;

CREATE INDEX authored_field_erasure_owner ON content.authored_field (author_account_id, route, id) WHERE (author_account_id IS NOT NULL);

CREATE INDEX benchmark_active ON content.benchmark_version (owner_id, id DESC) WHERE deleted_at IS NULL;

CREATE INDEX benchmark_respondent ON content.benchmark_response (account_id, version_id, target_id, task);

CREATE INDEX benchmark_stalled ON content.benchmark_entry (started_at) WHERE (state = 'running'::text);

CREATE INDEX benchmark_subject ON content.benchmark_version (subject_id, id DESC) WHERE deleted_at IS NULL;

CREATE INDEX benchmark_waiting ON content.benchmark_entry (created_at, id) WHERE (state = 'pending'::text) AND deleted_at IS NULL;

CREATE INDEX board_global_directory_page ON content.publication_policy (route, board_id) WHERE ((realm_id IS NULL) AND (visibility = 'published'::text));

CREATE INDEX board_global_directory_purpose_page ON content.publication_policy (purpose, route, board_id) WHERE ((realm_id IS NULL) AND (visibility = 'published'::text));

CREATE INDEX board_report_candidate_page_idx ON content.publication_report_candidate (route, board_id, created_at DESC, report_id DESC) INCLUDE (report_route, target_kind, target_id);

CREATE INDEX board_slow_actor_key_idx ON content.publication_slow_actor (actor_key, route, board_id);

CREATE INDEX board_slow_actor_no_post_idx ON content.publication_slow_actor (route, board_id, actor_key) WHERE (posted_at IS NULL);

CREATE INDEX board_slow_actor_retention_idx ON content.publication_slow_actor (posted_at, route, board_id, actor_key);

CREATE INDEX board_slow_permit_actor_key_idx ON content.publication_slow_permit (actor_key, route, board_id, command_key);

CREATE UNIQUE INDEX board_slow_permit_one_active_actor_idx ON content.publication_slow_permit (route, board_id, actor_key) WHERE (state = ANY (ARRAY['reserved'::text, 'in_flight'::text, 'reconciling'::text]));

CREATE INDEX board_slow_permit_recovery_idx ON content.publication_slow_permit (updated_at, route, board_id, actor_key, command_key) WHERE (state = ANY (ARRAY['reserved'::text, 'in_flight'::text, 'reconciling'::text]));

CREATE INDEX board_slow_permit_retention_idx ON content.publication_slow_permit (completed_at, route, board_id, actor_key, command_key) WHERE (state = ANY (ARRAY['complete'::text, 'cancelled'::text, 'pruning'::text]));

CREATE INDEX board_thread_active_page_idx ON content.publication_policy_thread (route, board_id, active_rank DESC, thread_id);

CREATE INDEX board_thread_hot_page_idx ON content.publication_policy_thread (route, board_id, hot_rank DESC, thread_id);

CREATE INDEX publication_policy_classification_page_idx ON content.publication_policy_classification (route, board_id, published_at, thread_id);

CREATE INDEX classification_pending_board_idx ON content.classification_pending (board_id, thread_id);

CREATE INDEX classification_pending_due_idx ON content.classification_pending (thread_id, board_id);

CREATE INDEX publication_policy_choice_page_idx ON content.publication_policy_choice (route, board_id, choice_id, published_at, thread_id);

CREATE INDEX board_thread_page_idx ON content.publication_policy_thread (route, board_id, created_at, thread_id);

CREATE INDEX board_thread_publication_idx ON content.publication_policy_thread (route, board_id, published_at, thread_id) WHERE published_at IS NOT NULL;

CREATE UNIQUE INDEX board_thread_pin_position_idx ON content.publication_policy_thread (route, board_id, pin_slot) INCLUDE (thread_id) WHERE (pin_slot IS NOT NULL);

CREATE INDEX board_thread_rank_refresh_idx ON content.publication_policy_thread (route, rank_refreshed_at, board_id, thread_id) WHERE (active_rank <> (0)::double precision);

CREATE INDEX board_watch_account_idx ON content.publication_watch (route, watcher_account_id, created_at, watch_id) INCLUDE (board_id, revision, choice_ids) WHERE watching;

CREATE INDEX board_watch_fanout_idx ON content.publication_watch (board_id, created_at, watch_id) INCLUDE (route, watcher_account_id) WHERE watching AND cardinality(choice_ids) = 0;

CREATE INDEX board_watch_choice_fanout_idx ON content.publication_watch_choice (board_id, choice_id, enrolled_at, watch_id) INCLUDE (route, watcher_account_id);

CREATE INDEX board_watch_notice_retention_due ON content.publication_watch_notice_work (published_at, route);

CREATE INDEX board_watch_notice_work_expire_idx ON content.publication_watch_notice_work (route, published_at, post_id);

CREATE INDEX catalogue_report_candidate_kind_page_idx ON content.catalogue_report_candidate (route, target_kind, created_at DESC, report_id DESC) INCLUDE (report_route, subject_id);

CREATE INDEX catalogue_report_candidate_page_idx ON content.catalogue_report_candidate (route, created_at DESC, report_id DESC) INCLUDE (report_route, subject_id);

CREATE INDEX community_poll_ballot_erasure ON content.community_poll_ballot (account_id, route, thread_id);

CREATE INDEX community_poll_public_directory ON content.community_poll (realm_id, directory_ends_at DESC, thread_id DESC) WHERE ((realm_id IS NOT NULL) AND directory_published AND (question IS NOT NULL));

CREATE INDEX conversation_activity_board_frontier_pending_idx ON content.conversation_activity_board_frontier (route, board_id) WHERE (NOT complete);

CREATE INDEX conversation_activity_board_members ON content.thread (board_id, thread_id) INCLUDE (route);

CREATE INDEX conversation_activity_live_prefix_idx ON content.conversation_activity_episode (route, thread_id, contributed_at DESC, post_id DESC) INCLUDE (opening) WHERE (native_eligible AND (contributed_at IS NOT NULL));

CREATE UNIQUE INDEX conversation_activity_opening_idx ON content.conversation_activity_episode (route, thread_id) WHERE opening;

CREATE INDEX conversation_activity_pending_time_idx ON content.conversation_activity_episode (repair_pending_since, route, thread_id) WHERE (opening AND (repair_pending_since IS NOT NULL));

CREATE INDEX conversation_activity_public_latest_idx ON content.conversation_activity_episode (route, thread_id, included_generation, contributed_at DESC, post_id DESC) WHERE (included_generation IS NOT NULL);

CREATE INDEX conversation_activity_public_post_page_idx ON content.post (route, thread_id, created_at, post_id) WHERE ((availability = 'available'::text) AND (visibility = 'published'::text) AND (NOT author_erased));

CREATE INDEX conversation_activity_repair_idx ON content.conversation_activity_episode (route, thread_id, post_id) WHERE (opening AND (coverage_state = ANY (ARRAY['uncovered'::text, 'repairing'::text])));

CREATE UNIQUE INDEX conversation_notice_mute_active_idx ON content.conversation_notice_mute (route, account_id, mute_id) WHERE (unmuted_at IS NULL);

CREATE INDEX conversation_notice_mute_due_idx ON content.conversation_notice_mute (unmuted_at, route) WHERE (unmuted_at IS NOT NULL);

CREATE INDEX conversation_notice_mute_expire_idx ON content.conversation_notice_mute (route, unmuted_at, account_id, thread_id) WHERE (unmuted_at IS NOT NULL);

CREATE INDEX conversation_active ON content.conversation (route, owner_account_id, conversation_id) WHERE deleted_at IS NULL;

CREATE INDEX conversation_owned ON content.conversation (route, owner_account_id, conversation_id);

CREATE INDEX conversation_subject_public ON content.conversation_subject (public_id);

CREATE UNIQUE INDEX favorite_target_key ON content.favorite (route, account_id, target_family, target_id) WHERE deleted_at IS NULL;

CREATE INDEX favorite_created_idx ON content.favorite (route, account_id, created_at, favorite_id) WHERE deleted_at IS NULL;

CREATE INDEX favorite_ranked_idx ON content.favorite (route, account_id, ranked_at, favorite_id) WHERE deleted_at IS NULL;

CREATE INDEX favorite_record_audience_page ON content.favorite (route, account_id, audience, created_at, favorite_id) WHERE deleted_at IS NULL;

CREATE INDEX feed_activity_expiry ON content.feed_activity (partition_no, occurred_at, route, target_type, target_id, activity_id);

CREATE INDEX feed_activity_recent ON content.feed_activity (route, target_type, target_id, occurred_at DESC, activity_id DESC);

CREATE INDEX feed_activity_retention_due ON content.feed_activity (occurred_at, partition_no);

CREATE INDEX feed_inbox_expiry ON content.feed_inbox (partition_no, occurred_at, route, account_id, activity_id);

CREATE INDEX feed_inbox_recent ON content.feed_inbox (route, account_id, occurred_at DESC, activity_id DESC);

CREATE INDEX feed_inbox_retention_due ON content.feed_inbox (occurred_at, partition_no);

CREATE INDEX hosted_catalogue_subject_page_idx ON content.hosted_catalogue_subject (route, subject_id, catalogue_id) WHERE active;

CREATE INDEX hosted_chapter_language_page ON content.hosted_chapter_language_key (route, catalogue_id, occurrence_id, draft_start, first_version, language);

CREATE INDEX hosted_chapter_language_snapshot_page ON content.hosted_chapter_language_snapshot (route, catalogue_id, namespace_id, occurrence_id, first_version, language);

CREATE INDEX hosted_chapter_language_target ON content.hosted_chapter_language_binding (((target ->> 'postId'::text)), ((target ->> 'revisionId'::text)), route, catalogue_id, occurrence_id, language, version) WHERE (target IS NOT NULL);

CREATE INDEX hosted_occurrence_child_depth_asof ON content.hosted_occurrence_state_version (route, catalogue_id, generation_id, parent_occurrence_id, COALESCE(subtree_height, content.hosted_occurrence_subtree_height(occurrence_state)) DESC, occurrence_id, sequence DESC) WHERE ((NOT is_deleted) AND (COALESCE(subtree_height, content.hosted_occurrence_subtree_height(occurrence_state)) IS NOT NULL));

CREATE INDEX hosted_occurrence_state_asof ON content.hosted_occurrence_state_version (route, catalogue_id, generation_id, occurrence_id, sequence DESC);

CREATE INDEX hosted_order_node_asof ON content.hosted_order_node_version (route, catalogue_id, generation_id, index_kind, node_id, sequence DESC);

CREATE INDEX hosted_post_census_idx ON content.hosted_catalogue (route, catalogue_id) WHERE (thread_id IS NOT NULL);

CREATE INDEX hosted_publication_activation_state_idx ON content.hosted_publication_activation (route, catalogue_id, state, stage_id);

CREATE INDEX hosted_publication_retention_pending_due ON content.hosted_publication_retention_pending (available_at, route, catalogue_id, stage_id);

CREATE INDEX hosted_publication_staging_active_ordered_generation ON content.hosted_publication_staging (route, catalogue_id, source_ordered_generation_id) WHERE (status <> ALL (ARRAY['cancelled'::text, 'expired'::text, 'failed'::text]));

CREATE INDEX hosted_publication_staging_candidate_parent ON content.hosted_publication_staging_candidate (route, catalogue_id, stage_id, parent_id);

CREATE INDEX hosted_publication_staging_candidate_target ON content.hosted_publication_staging_candidate (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256, occurrence_id) WHERE (kind = 'chapter'::text);

CREATE INDEX hosted_publication_staging_expiry ON content.hosted_publication_staging (route, expires_at, catalogue_id, stage_id);

CREATE INDEX hosted_publication_staging_input_identity ON content.hosted_publication_staging_input (route, catalogue_id, stage_id, occurrence_id, input_position);

CREATE INDEX hosted_publication_staging_input_pending ON content.hosted_publication_staging_input (route, catalogue_id, stage_id, input_position) WHERE (settlement = 'pending'::text);

CREATE INDEX hosted_release_candidate ON content.hosted_chapter_release (route, catalogue_id, candidate_generation_id, occurrence_id, candidate_sequence) WHERE (candidate_generation_id IS NOT NULL);

CREATE INDEX hosted_release_first ON content.hosted_chapter_release (route, catalogue_id, occurrence_id, language, released_at);

CREATE INDEX hosted_release_language ON content.hosted_chapter_release (route, catalogue_id, namespace_id, occurrence_id, language) WHERE (namespace_id IS NOT NULL);

CREATE INDEX hosted_release_order ON content.hosted_chapter_release (route, catalogue_id, set_id, language, released_at DESC, occurrence_id DESC);

CREATE INDEX hosted_sibling_root_asof ON content.hosted_sibling_root_version (route, catalogue_id, generation_id, parent_is_null, parent_key, sequence DESC) INCLUDE (root_node_id);

CREATE INDEX hosted_staging_language_occurrence ON content.hosted_publication_staging_candidate (route, catalogue_id, stage_id, source_order) WHERE (body_languages IS NOT NULL);

CREATE INDEX hosted_structure_revision_history_idx ON content.hosted_structure_revision (route, catalogue_id, created_at DESC, revision_id DESC) INCLUDE (kind, source_revision_id);

CREATE INDEX hosted_thread_catalogue_page_idx ON content.hosted_catalogue (route, thread_id, catalogue_id) WHERE ((thread_id IS NOT NULL) AND (publication_id IS NOT NULL));

CREATE INDEX hosted_version_release_candidate_state_idx ON content.hosted_version_release_candidate (route, catalogue_id, status, stage_id);

CREATE INDEX hosted_version_revision_generation_kind ON content.hosted_version_revision (route, catalogue_id, generation_id, revision_kind);

CREATE INDEX knowledge_document_hold ON content.knowledge_document (route, notebook_id, document_id) WHERE legal_hold;

CREATE INDEX knowledge_document_title ON content.knowledge_document (route, notebook_id, title_key, document_id) WHERE ((deleted_at IS NULL) AND (purge_started_at IS NULL) AND (NOT purge_completed) AND (NOT account_erased));

CREATE INDEX knowledge_document_trash_page ON content.knowledge_document (route, notebook_id, deleted_at DESC, document_id DESC) WHERE ((deleted_at IS NOT NULL) AND (purge_started_at IS NULL) AND (NOT purge_completed) AND (NOT account_erased));

CREATE INDEX knowledge_lifecycle_frontier_pending ON content.knowledge_lifecycle_frontier (route, notebook_id, root_document_id, parent_placement_id) WHERE (NOT exhausted);

CREATE INDEX knowledge_lifecycle_restore_pending ON content.knowledge_lifecycle_restore (route, started_at, root_document_id) WHERE (state = 'running'::text);

CREATE INDEX knowledge_notebook_erasure_owner ON content.knowledge_notebook (route, owner_account_id, notebook_id);

CREATE INDEX knowledge_notebook_owner_page ON content.knowledge_notebook (route, owner_account_id, created_at DESC, notebook_id);

CREATE INDEX knowledge_notebook_owner_subject_page ON content.knowledge_notebook (route, owner_account_id, subject_id, created_at DESC, notebook_id) WHERE (NOT account_erased);

CREATE INDEX knowledge_placement_child_height ON content.knowledge_placement (route, notebook_id, parent_id, subtree_height DESC, placement_id);

CREATE INDEX knowledge_placement_children ON content.knowledge_placement (route, notebook_id, parent_id, "position", placement_id);

CREATE INDEX knowledge_publication_subject_page ON content.knowledge_publication (route, subject_id, published_at DESC, document_id, publication_id);

CREATE INDEX knowledge_revision_author_locator ON content.knowledge_revision (author_account_id, route, document_id, revision_id) WHERE (author_account_id IS NOT NULL);

CREATE INDEX knowledge_revision_history ON content.knowledge_revision (route, document_id, created_at DESC, revision_id DESC);

CREATE INDEX knowledge_structure_change_history ON content.knowledge_structure_change (route, notebook_id, revision_number DESC, placement_id);

CREATE INDEX knowledge_structure_parent_root_at ON content.knowledge_structure_parent_root (route, notebook_id, parent_id, revision_number DESC);

CREATE INDEX manuscript_author ON content.manuscript (route, author_account_id, catalogue_id, document_id);

CREATE INDEX manuscript_chapters ON content.manuscript (route, catalogue_id, updated_at DESC, document_id DESC) WHERE (document_id <> catalogue_id);

CREATE INDEX manuscript_exact_decisions ON content.moderation_decision (route, target_id, manuscript_revision_id, security_revision DESC) WHERE (target_kind = 'manuscript'::text);

CREATE INDEX manuscript_history ON content.manuscript_revision (route, catalogue_id, document_id, recorded_at DESC, revision_id DESC);

CREATE INDEX manuscript_owned_opening_idx ON content.manuscript (route, author_account_id, created_at DESC, catalogue_id) WHERE ((document_id = catalogue_id) AND (availability = 'available'::text) AND (NOT author_erased) AND (visibility = ANY (ARRAY['draft'::text, 'published'::text])));

CREATE INDEX manuscript_pending_appeals ON content.moderation_appeal (route, manuscript_id, created_at DESC, appeal_id DESC) WHERE ((outcome IS NULL) AND (manuscript_id IS NOT NULL) AND (appellant_account_id IS NOT NULL));

CREATE INDEX manuscript_pending_erasure ON content.manuscript (route, author_account_id, catalogue_id, document_id) WHERE ((NOT author_erased) OR (availability <> 'erased'::text));

CREATE INDEX manuscript_revision_pending_erasure ON content.manuscript_revision (route, catalogue_id, document_id, revision_id) WHERE (availability = 'available'::text);

CREATE UNIQUE INDEX manuscript_revision_restriction_live ON content.manuscript_revision_restriction (route, revision_id) WHERE (lifted_at IS NULL);

CREATE INDEX manuscript_whole_decisions ON content.moderation_decision (route, target_id, security_revision DESC) WHERE ((target_kind = 'manuscript'::text) AND (prior_visibility IS NOT NULL));

CREATE INDEX media_collection_due ON content.media (created_at, route) WHERE ((claimed_at IS NULL) AND state IN ('reserved','rejected') AND (NOT erased) AND (NOT collection_pending));

CREATE INDEX media_collection_eligible_idx ON content.media (route, created_at, media_id) WHERE ((claimed_at IS NULL) AND state IN ('reserved','rejected') AND (NOT erased) AND (NOT collection_pending));

CREATE INDEX media_collection_pending_idx ON content.media (route, created_at, media_id) WHERE collection_pending;

CREATE INDEX media_cover_reference_idx ON content.media (route, media_id) WHERE ((purpose = 'cover'::text) AND (state = 'available'::text) AND (NOT erased) AND (NOT collection_pending) AND (NOT taken_down));

CREATE INDEX media_erasure_owner ON content.media (uploader_id, route, media_id) WHERE (uploader_id IS NOT NULL);

CREATE INDEX media_manuscript_erasure ON content.media (route, container_id, claimed_document_id, media_id) WHERE ((purpose = 'manuscript-image'::text) AND (NOT erased));

CREATE UNIQUE INDEX media_variant_slot_idx ON content.media_variant (route, media_id, ((
CASE format
    WHEN 'avif'::text THEN 0
    ELSE 6
END +
CASE
    WHEN (width < 320) THEN 1
    ELSE array_position(ARRAY[320, 640, 960, 1280, 1920, 2560], width)
END)));

CREATE INDEX moderation_appeal_board_pending_idx ON content.moderation_appeal_board (route, board_id, created_at DESC, appeal_id DESC) WHERE pending;

CREATE INDEX moderation_appeal_erasure_appellant ON content.moderation_appeal (appellant_account_id, route, appeal_id);

CREATE INDEX moderation_appeal_erasure_resolver ON content.moderation_appeal (resolver_account_id, route, appeal_id);

CREATE INDEX moderation_appeal_thread_pending_idx ON content.moderation_appeal (route, thread_id, created_at DESC, appeal_id DESC) WHERE ((outcome IS NULL) AND (appellant_account_id IS NOT NULL));

CREATE INDEX moderation_decision_board_kind_page_idx ON content.moderation_decision_board (route, board_id, target_kind, decided_at DESC, decision_id DESC) INCLUDE (target_id);

CREATE INDEX moderation_decision_board_page_idx ON content.moderation_decision_board (route, board_id, decided_at DESC, decision_id DESC) INCLUDE (target_kind, target_id);

CREATE INDEX moderation_directory_reference_realm ON content.moderation_directory_reference (realm_id, route, board_id);

CREATE INDEX moderation_decision_erasure_decider ON content.moderation_decision (decider_account_id, route, decision_id);

CREATE INDEX notice_actor_erasure ON content.notice (actor_id, route, notice_id);

CREATE INDEX notice_finalization_recipient_created_idx ON content.notice_finalization (route, recipient_id, created_at, kind, source_id);

CREATE INDEX notice_finalization_retention_due ON content.notice_finalization (created_at, route);

CREATE INDEX notice_finalization_route_created_idx ON content.notice_finalization (route, created_at, recipient_id, kind, source_id);

CREATE INDEX notice_recipient_answer_change_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC) WHERE kind = 'answer_change';

CREATE INDEX notice_recipient_status_change_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC) WHERE kind = 'status_change';

CREATE INDEX notice_recipient_discussion_view_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC) WHERE kind = 'discussion_view';

CREATE INDEX notice_recipient_created_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC);

CREATE INDEX notice_recipient_mention_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'mention'::text);

CREATE INDEX notice_recipient_moderation_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'moderation_decision'::text);

CREATE INDEX notice_retention_due ON content.notice (created_at, route);

CREATE INDEX notice_route_created_idx ON content.notice (route, created_at, notice_id);

CREATE UNIQUE INDEX notice_route_kind_source_recipient_idx ON content.notice (route, kind, source_id, recipient_id);

CREATE INDEX notice_seen_command_retention_due ON content.notice_seen_command (created_at, route);

CREATE INDEX notice_seen_command_route_created_idx ON content.notice_seen_command (route, created_at, account_id, operation, receipt_key);

CREATE INDEX operation_erasure_actor ON content.operation (actor_account_id, route, operation_id);

CREATE INDEX operation_erasure_author ON content.operation (author_account_id, route, operation_id);

CREATE INDEX operation_erasure_initiator ON content.operation (initiator_account_id, route, operation_id);

CREATE INDEX operation_erasure_original_operator ON content.operation (original_operator_account_id, route, operation_id);

CREATE INDEX operation_erasure_requested_by ON content.operation (split_part(actor_requested_by, ':'::text, 4), route, operation_id);

CREATE INDEX post_deleted_page_idx ON content.post (route, deleted_at, post_id) WHERE ((deleted_at IS NOT NULL) AND (NOT purge_completed));

CREATE INDEX post_erasure_owner ON content.post (author_account_id, route, post_id) WHERE (((availability = 'available'::text) AND (NOT author_erased)) OR ((availability = 'erased'::text) AND (purge_started_at IS NULL) AND (NOT purge_completed)));

CREATE INDEX post_erasure_purge ON content.post (author_account_id, route, post_id) WHERE ((availability = 'erased'::text) AND (NOT purge_completed));

CREATE INDEX post_hosted_owner_idx ON content.post (route, author_account_id, created_at DESC, post_id) INCLUDE (thread_id) WHERE ((hosted_locator_pending IS NOT NULL) AND (availability = 'available'::text) AND (NOT author_erased) AND (visibility = ANY (ARRAY['draft'::text, 'published'::text, 'protected'::text])));

CREATE INDEX post_hosted_pending_author_idx ON content.post (author_account_id, route, post_id) WHERE hosted_locator_pending;

CREATE INDEX post_hosted_pending_page_idx ON content.post (route, post_id) WHERE hosted_locator_pending;

CREATE INDEX post_pending_draft_locator_idx ON content.post (author_account_id, route, post_id) WHERE (draft_locator_pending AND (visibility = 'draft'::text) AND (availability = 'available'::text));

CREATE INDEX post_purge_due ON content.post (deleted_at, route) WHERE ((deleted_at IS NOT NULL) AND (NOT purge_completed));

CREATE INDEX post_report_decisions ON content.moderation_decision (route, target_id, revision_id, security_revision DESC) WHERE (target_kind = 'post'::text);

CREATE INDEX post_revision_restriction_decision_idx ON content.post_revision_restriction (route, decision_id, revision_id);

CREATE UNIQUE INDEX post_revision_restriction_live_revision_key ON content.post_revision_restriction (route, revision_id) WHERE (lifted_at IS NULL);

CREATE INDEX post_thread_author_page_idx ON content.post (route, thread_id, author_account_id, created_at, post_id);

CREATE INDEX post_thread_page_idx ON content.post (route, thread_id, created_at, post_id);

CREATE INDEX publication_frequency_shadow_coverage_expiry_idx ON content.publication_frequency_shadow_coverage (bucket, route, reason);

CREATE INDEX publication_frequency_shadow_group_due_idx ON content.publication_frequency_shadow_group (due_at, route, board_id, actor_key) WHERE ((due_at IS NOT NULL) AND (blocked_until IS NULL));

CREATE INDEX publication_frequency_shadow_group_expiry_idx ON content.publication_frequency_shadow_group (expires_at, route, board_id, actor_key) WHERE (due_at IS NULL);

CREATE INDEX publication_frequency_shadow_locator_expiry_idx ON content.publication_frequency_shadow_locator (expires_at, route, account_id, board_route, board_id, actor_key);

CREATE INDEX publication_frequency_shadow_observation_time_idx ON content.publication_frequency_shadow_observation (route, board_id, actor_key, recorded_at, post_id);

CREATE INDEX publication_frequency_shadow_result_expiry_idx ON content.publication_frequency_shadow_result (expires_at, route, board_id, actor_key, terminal_minute);

CREATE INDEX publication_frequency_signal_expiry_idx ON content.publication_frequency_signal (expires_at, route, board_id, signal_id);

CREATE INDEX publication_frequency_signal_page_idx ON content.publication_frequency_signal (route, board_id, ((reviewed_at IS NOT NULL)), detected_at DESC, signal_id DESC);

CREATE INDEX publication_frequency_signal_route_expiry_idx ON content.publication_frequency_signal (route, expires_at);

CREATE INDEX publication_frequency_window_expiry_idx ON content.publication_frequency_window (expires_at, route, board_id, actor_key, starts_at);

CREATE INDEX publication_frequency_window_route_expiry_idx ON content.publication_frequency_window (route, expires_at);

CREATE INDEX discussion_reply_activity_idx ON content.post
  (route, thread_id, (COALESCE(published_from_draft_at, created_at)) DESC, post_id DESC)
  WHERE availability='available' AND visibility IN ('published','protected');
CREATE INDEX board_discussion_activity_idx ON content.publication_policy_thread
  (route, board_id, last_activity_at DESC, thread_id DESC) WHERE published_at IS NOT NULL;
CREATE INDEX subject_discussion_activity_idx ON content.subject_thread
  (route, subject_id, kind, question, last_activity_at DESC, thread_id DESC) WHERE published_at IS NOT NULL;
CREATE INDEX subject_place_activity_idx ON content.subject_thread
  (route, subject_id, place_id, kind, last_activity_at DESC, thread_id DESC) WHERE published_at IS NOT NULL;

CREATE INDEX publication_policy_community_feed_idx ON content.publication_policy_thread (route, board_id, published_at DESC, thread_id DESC) WHERE ((published_at IS NOT NULL) AND (NOT question));

CREATE INDEX reaction_contribution_erasure ON content.reaction_contribution (actor_account_id, route, target_id);

CREATE INDEX reaction_liked_subject ON content.reaction (route, actor_account_id, target_id) WHERE ((target_kind = 'subject'::text) AND (kind = ANY (ARRAY['like'::text, 'love'::text])));

CREATE INDEX reaction_likes ON content.reaction (route, actor_account_id, updated_at, target_id) WHERE (kind = ANY (ARRAY['like'::text, 'love'::text]));

CREATE INDEX reaction_likes_audience ON content.reaction (route, actor_account_id, audience, updated_at, target_id) WHERE (kind = ANY (ARRAY['like'::text, 'love'::text]));

CREATE INDEX realm_discovery_operation_recovery ON content.realm_discovery_operation (route, intent, generation) WHERE ((NOT projected) AND (phase = ANY (ARRAY['applied'::text, 'aborted'::text])));

CREATE INDEX realm_subject_pending_due ON content.realm_subject_pending (thread_id);

CREATE INDEX realm_subject_pending_range ON content.realm_subject_pending (realm_id, board_id, published_at, thread_id);

CREATE INDEX realm_subject_pending_edits ON content.realm_subject_pending (realm_id, board_id, published_at, thread_id) WHERE edited;

CREATE INDEX realm_subject_candidate_active_thread ON content.realm_subject_candidate (route, realm_id, thread_id, original_id) WHERE active;

CREATE INDEX realm_subject_discussion_published ON content.realm_subject_candidate (route, realm_id, board_id, original_id, thread_published_at, thread_id) WHERE (active AND kind = 'discussion' AND thread_published_at IS NOT NULL);

CREATE INDEX realm_subject_candidate_original ON content.realm_subject_candidate (original_id, route, realm_id, thread_id);

CREATE INDEX realm_subject_candidate_prefix ON content.realm_subject_candidate (route, realm_id, terminal_id, original_id, thread_id) WHERE (active AND (terminal_id IS NOT NULL));

CREATE INDEX realm_subject_candidate_thread ON content.realm_subject_candidate (route, realm_id, thread_id, original_id);

CREATE INDEX realm_subject_candidate_unresolved ON content.realm_subject_candidate (route, realm_id, original_id, thread_id) WHERE (active AND (terminal_id IS NULL));

CREATE INDEX realm_subject_identity_work_pending ON content.realm_subject_identity_work (route, source_partition, source_epoch, source_position, event_id) WHERE (NOT complete);

CREATE INDEX realm_subject_discussion_selection ON content.realm_subject_candidate (route, realm_id, discussion_type, terminal_id, thread_id) WHERE (active AND (kind = 'discussion'::text) AND (discussion_type IS NOT NULL) AND (original_id = terminal_id));

CREATE INDEX report_assignment_page ON content.report_assignment (route, account_id, report_id) WHERE active;

CREATE INDEX report_erasure_owner ON content.report (reporter_account_id, route, report_id);

CREATE INDEX report_erasure_resolver ON content.report (resolved_by, route, report_id);

CREATE INDEX report_erasure_target ON content.report (target_kind, target_id, route, report_id);

CREATE UNIQUE INDEX report_outcome_continuation_idx ON content.report_outcome_work (route, continuation_id) WHERE (continuation_id IS NOT NULL);

CREATE INDEX report_reporter_received_page ON content.report_reporter (route, reporter_account_id, created_at DESC, report_id DESC) WHERE (created_at IS NOT NULL);

CREATE INDEX report_target_open_idx ON content.report_target (route, target_kind, target_id, created_at DESC, report_id DESC) WHERE pending;

CREATE INDEX report_target_open_revision_idx ON content.report_target (route, target_kind, target_id, revision_id, created_at DESC, report_id DESC) WHERE pending;

CREATE INDEX report_target_page_idx ON content.report_target (route, target_kind, target_id, created_at DESC, report_id DESC) INCLUDE (report_route);

CREATE INDEX report_triage_erasure_actor ON content.report_triage (actor_id, route, report_id, revision);

CREATE INDEX report_triage_erasure_assignee ON content.report_triage (assignee_id, route, report_id, revision);

CREATE INDEX report_triage_erasure_offer ON content.report_triage (offered_to, route, report_id, revision);

CREATE INDEX report_triage_notes ON content.report_triage (route, report_id, revision DESC) WHERE (note IS NOT NULL);

CREATE INDEX review_discovery_change_latest ON content.review_discovery_change (route, thread_id, "position" DESC);

CREATE INDEX review_discovery_dependency_all ON content.review_discovery_dependency (route, thread_id) WHERE (gate_kind = 'thread'::text);

CREATE INDEX review_discovery_dependency_gate ON content.review_discovery_dependency (gate_kind, gate_key, route, thread_id);

CREATE INDEX review_discovery_dependency_resource ON content.review_discovery_dependency (gate_key, route, thread_id);

CREATE INDEX review_discovery_work_pending ON content.review_discovery_work (route, id) WHERE (complete = false);

CREATE INDEX revision_disclosure_catalogue_idx ON content.revision_disclosure (catalogue_route, catalogue_id, route, disclosure_id);

CREATE UNIQUE INDEX revision_disclosure_issued_key ON content.revision_disclosure (route, catalogue_id, thread_id, post_id, revision_id, body_sha256) WHERE (revoked_at IS NULL);

CREATE INDEX revision_disclosure_post_idx ON content.revision_disclosure (route, post_id, disclosure_id);

CREATE INDEX revision_disclosure_revision_idx ON content.revision_disclosure (route, revision_id, disclosure_id);

CREATE INDEX revision_disclosure_thread_idx ON content.revision_disclosure (route, thread_id, disclosure_id);

CREATE INDEX revision_post_page_idx ON content.revision (route, post_id, recorded_at, revision_id);

CREATE INDEX subject_community_feed_idx ON content.subject_thread (route, subject_id, kind, question, published_at DESC, thread_id DESC) WHERE (published_at IS NOT NULL);

CREATE INDEX subject_reactor_erasure ON content.subject_reactor (actor_account_id, route, subject_id);

CREATE INDEX subject_thread_page_idx ON content.subject_thread (route, subject_id, place_id, kind, last_activity_at DESC, thread_id);

CREATE INDEX subject_thread_publication_idx ON content.subject_thread (route, subject_id, place_id, kind, published_at DESC, thread_id DESC) WHERE (published_at IS NOT NULL);

CREATE INDEX thread_author_work_reviews_idx ON content.thread (route, author_account_id, review_subject_id, created_at DESC, thread_id DESC) WHERE ((kind = 'review'::text) AND review_live AND (availability = 'available'::text) AND (visibility <> 'taken_down'::text));

CREATE UNIQUE INDEX thread_one_live_review_idx ON content.thread (route, publication_place_id, author_account_id, review_subject_id) WHERE ((kind = 'review'::text) AND review_live AND (availability = 'available'::text) AND (visibility <> 'taken_down'::text));

CREATE INDEX thread_review_discovery_page_idx ON content.thread (route, thread_id) WHERE ((kind = 'review'::text) AND review_live AND (availability = 'available'::text) AND (visibility = 'published'::text));

CREATE INDEX thread_review_discovery_population_idx ON content.thread (route, thread_id) WHERE (kind = 'review'::text);

CREATE INDEX thread_review_discovery_recent_idx ON content.thread (published_at DESC, thread_id) INCLUDE (review_subject_id) WHERE ((kind = 'review'::text) AND review_live AND (availability = 'available'::text) AND (visibility = 'published'::text) AND (published_at IS NOT NULL));

CREATE INDEX thread_watch_account_idx ON content.thread_watch (route, watcher_account_id, created_at, thread_id) INCLUDE (watch_id);

CREATE INDEX thread_watch_fanout_idx ON content.thread_watch (thread_id, created_at, watch_id) INCLUDE (route, watcher_account_id);

CREATE INDEX thread_watch_management_idx ON content.thread_watch (route, watcher_account_id, created_at, watch_id) INCLUDE (thread_id);

CREATE INDEX thread_watch_notice_retention_due ON content.thread_watch_notice_work (published_at, route);

CREATE INDEX thread_watch_notice_work_expire_idx ON content.thread_watch_notice_work (route, published_at, source_id);

-- Initial state
INSERT INTO content.hosted_owned_progress (singleton, after_route, after_catalogue)
VALUES (0, 0, '00000000-0000-0000-0000-000000000000');
INSERT INTO content.hosted_publication_retention_adoption_cursor DEFAULT VALUES;
INSERT INTO content.own_draft_progress (singleton, after_route, after_thread, after_post)
VALUES (0, 0, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000');
INSERT INTO content.realm_subject_sweep_state DEFAULT VALUES;
INSERT INTO content.realm_subject_repair DEFAULT VALUES;

INSERT INTO content.reaction_projection_baseline (source_partition, source_epoch, source_position)
SELECT partition_no, epoch, position FROM core.partition;
INSERT INTO content.report_locator_cut (partition_no, epoch, position, expected, notified)
SELECT partition_no, epoch, position, 0, true FROM core.partition;
INSERT INTO content.report_locator_coverage (route, expected, installed)
SELECT 0, count(*), count(*) FROM content.report_locator_cut;
INSERT INTO content.report_locator_installed (route, source_partition, epoch, position, expected)
SELECT 0, partition_no, epoch, position, expected FROM content.report_locator_cut;

-- Assign fresh version-8 identities in Global's route to its two publication policies.
INSERT INTO content.publication_policy
    (route, board_id, title, visibility, security_revision, purpose, recorded_transaction_id)
SELECT 0, overlay(overlay(gen_random_uuid()::text placing '8' from 15 for 1) placing '0000' from 25 for 4)::uuid,
       'Global', 'published', 1, purpose, gen_random_uuid()
FROM (VALUES ('discussion'), ('reviews')) AS policy(purpose);

INSERT INTO content.moderation_directory_install (generation, cut_route, cut_id)
VALUES (4, 0, '00000000-0000-8000-8000-000000000001');
INSERT INTO content.moderation_directory_reference (route, board_id, realm_id)
SELECT route, board_id, realm_id FROM content.publication_policy;
INSERT INTO content.review_census_source_frontier (route, revision) VALUES (0, 2);
-- Global context and both policy identities are present before publication writers run.
UPDATE core.publication_authority_epoch SET epoch = 3 WHERE home_no = 0;

-- Triggers
CREATE TRIGGER author_item_identity BEFORE UPDATE ON content.author_item
    FOR EACH ROW EXECUTE FUNCTION content.guard_author_item();

CREATE TRIGGER authored_field_immutable BEFORE INSERT OR DELETE OR UPDATE ON content.authored_field
    FOR EACH ROW EXECUTE FUNCTION content.guard_authored_field();

CREATE TRIGGER authored_field_purge_immutable BEFORE DELETE OR UPDATE ON content.authored_field_purge
    FOR EACH ROW EXECUTE FUNCTION content.guard_authored_field_purge();

CREATE TRIGGER board_identity BEFORE UPDATE ON content.publication_policy
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'board_id', 'realm_id', 'subject_id', 'created_at', 'purpose');

CREATE TRIGGER board_publication_authority AFTER INSERT OR DELETE OR UPDATE OF visibility, security_revision, realm_id ON content.publication_policy
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER board_discussion_order_move
AFTER UPDATE OF last_activity_at ON content.publication_policy_thread
FOR EACH ROW WHEN (OLD.published_at IS NOT NULL AND NEW.last_activity_at IS DISTINCT FROM OLD.last_activity_at)
EXECUTE FUNCTION content.record_discussion_order_move('board');

CREATE TRIGGER subject_discussion_order_move
AFTER UPDATE OF last_activity_at ON content.subject_thread
FOR EACH ROW WHEN (OLD.kind = 'discussion' AND OLD.published_at IS NOT NULL
                   AND NEW.last_activity_at IS DISTINCT FROM OLD.last_activity_at)
EXECUTE FUNCTION content.record_discussion_order_move('subject');

CREATE TRIGGER realm_subject_thread_source AFTER INSERT OR DELETE OR UPDATE OF visibility, availability, published_at ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.queue_realm_subject_source();

CREATE TRIGGER realm_subject_opening_source AFTER DELETE OR UPDATE OF head_revision_id, visibility, availability, deleted_at, author_erased ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.queue_realm_subject_source();

CREATE TRIGGER realm_subject_revision_source AFTER DELETE OR UPDATE OF availability, subject_ids ON content.revision
    FOR EACH ROW EXECUTE FUNCTION content.queue_realm_subject_source();

CREATE TRIGGER classification_link_projection AFTER INSERT OR UPDATE OR DELETE ON content.realm_subject_candidate
    FOR EACH ROW EXECUTE FUNCTION content.track_classification_link();

CREATE TRIGGER classification_source AFTER INSERT OR DELETE OR UPDATE OF classification_revision, classification_choices, visibility, availability, published_at ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.queue_classification_source();

CREATE TRIGGER classification_projection AFTER INSERT OR UPDATE OR DELETE ON content.publication_policy_classification
    FOR EACH ROW EXECUTE FUNCTION content.queue_classification_projection();

CREATE TRIGGER classification_choice_projection AFTER INSERT OR UPDATE OR DELETE ON content.publication_policy_choice
    FOR EACH ROW EXECUTE FUNCTION content.queue_classification_projection();

CREATE TRIGGER board_thread_identity BEFORE UPDATE ON content.publication_policy_thread
    FOR EACH ROW EXECUTE FUNCTION content.guard_board_thread();

CREATE TRIGGER edition_identity BEFORE DELETE OR UPDATE ON content.edition
    FOR EACH ROW EXECUTE FUNCTION content.guard_edition();

CREATE TRIGGER edition_publication_identity BEFORE DELETE OR UPDATE ON content.edition_publication
    FOR EACH ROW EXECUTE FUNCTION content.guard_edition_publication();

CREATE TRIGGER erasure_fence_publication_authority AFTER INSERT OR DELETE OR UPDATE OF closed_at ON content.erasure_fence
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER guard_appeal_parties BEFORE INSERT OR UPDATE ON content.moderation_appeal
    FOR EACH ROW EXECUTE FUNCTION content.guard_appeal_parties();

CREATE TRIGGER hosted_chapter_language_binding_guard BEFORE INSERT OR DELETE OR UPDATE ON content.hosted_chapter_language_binding
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_language_title();

CREATE TRIGGER hosted_chapter_language_namespace_guard BEFORE INSERT OR DELETE OR UPDATE ON content.hosted_chapter_language_namespace
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_language_namespace();

CREATE TRIGGER hosted_chapter_language_snapshot_guard BEFORE INSERT OR DELETE OR UPDATE ON content.hosted_chapter_language_snapshot
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_language_title();

CREATE TRIGGER hosted_chapter_purchase_binding_guard BEFORE INSERT OR DELETE OR UPDATE ON content.hosted_chapter_purchase_binding
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_chapter_purchase_binding();

CREATE TRIGGER hosted_locator_pending AFTER INSERT ON content.hosted_catalogue FOR EACH ROW WHEN ((new.thread_id IS NOT NULL)) EXECUTE FUNCTION content.mark_hosted_locator_pending();

CREATE TRIGGER hosted_occurrence_immutable BEFORE DELETE OR UPDATE ON content.hosted_occurrence
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_snapshot();

CREATE TRIGGER hosted_occurrence_state_terminal_insert BEFORE INSERT ON content.hosted_occurrence_state_version
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();

CREATE TRIGGER hosted_occurrence_state_version_immutable BEFORE DELETE OR UPDATE ON content.hosted_occurrence_state_version
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();

CREATE TRIGGER hosted_order_node_terminal_insert BEFORE INSERT ON content.hosted_order_node_version
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();

CREATE TRIGGER hosted_order_node_version_immutable BEFORE DELETE OR UPDATE ON content.hosted_order_node_version
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();

CREATE TRIGGER hosted_post_subject_first_release AFTER UPDATE OF publication_id ON content.hosted_catalogue FOR EACH ROW WHEN (((new.thread_id IS NOT NULL) AND (old.publication_id IS NULL) AND (new.publication_id IS NOT NULL))) EXECUTE FUNCTION content.index_hosted_post_subject();

CREATE TRIGGER hosted_publication_retention_pending_insert AFTER INSERT ON content.hosted_publication_staging
    FOR EACH ROW EXECUTE FUNCTION content.register_hosted_publication_retention_pending();

CREATE TRIGGER hosted_publication_staging_batch_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_batch
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();

CREATE TRIGGER hosted_publication_staging_binding_immutable BEFORE UPDATE ON content.hosted_publication_staging
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_binding();

CREATE TRIGGER hosted_publication_staging_candidate_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_candidate
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();

CREATE TRIGGER hosted_publication_staging_cleanup_insert_guard BEFORE INSERT ON content.hosted_publication_staging_cleanup
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_cleanup_insert();

CREATE TRIGGER hosted_publication_staging_cleanup_progress_guard BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_cleanup
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_cleanup_progress();

CREATE TRIGGER hosted_publication_staging_cleanup_step_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_cleanup_step
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();

CREATE TRIGGER hosted_publication_staging_seal_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_seal
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();

CREATE TRIGGER hosted_publication_staging_step_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_step
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();

CREATE TRIGGER hosted_publication_staging_target_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_target
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();

CREATE TRIGGER hosted_sibling_root_version_immutable BEFORE DELETE OR UPDATE ON content.hosted_sibling_root_version
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();

CREATE TRIGGER hosted_structure_immutable BEFORE DELETE OR UPDATE ON content.hosted_structure_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_snapshot();

CREATE TRIGGER hosted_tree_generation_candidate_cleanup_delete BEFORE DELETE ON content.hosted_tree_generation
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_candidate_generation_delete();

CREATE TRIGGER hosted_tree_generation_head_step BEFORE UPDATE ON content.hosted_tree_generation
    FOR EACH ROW EXECUTE FUNCTION content.advance_hosted_version_head();

CREATE TRIGGER hosted_tree_snapshot_version_immutable BEFORE DELETE OR UPDATE ON content.hosted_tree_snapshot_version
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();

CREATE TRIGGER hosted_version_release_candidate_cleanup_fence BEFORE INSERT OR UPDATE ON content.hosted_version_release_candidate
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_candidate_checkpoint_claim();

CREATE TRIGGER hosted_version_revision_candidate_cleanup_fence BEFORE INSERT ON content.hosted_version_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_candidate_revision_claim();

CREATE TRIGGER hosted_version_revision_immutable BEFORE DELETE OR UPDATE ON content.hosted_version_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_snapshot();

CREATE TRIGGER hosted_version_revision_retention_release AFTER INSERT ON content.hosted_version_revision
    FOR EACH ROW WHEN (NEW.generation_kind='candidate') EXECUTE FUNCTION content.release_hosted_publication_retention_pending();

CREATE TRIGGER imported_field_immutable BEFORE DELETE OR UPDATE ON content.imported_field
    FOR EACH ROW EXECUTE FUNCTION content.guard_imported_field();

CREATE TRIGGER knowledge_document_account_fence BEFORE INSERT OR UPDATE ON content.knowledge_document
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_account_fence();

CREATE TRIGGER knowledge_notebook_account_fence BEFORE INSERT OR UPDATE ON content.knowledge_notebook
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_account_fence();

CREATE TRIGGER knowledge_publication_immutable BEFORE DELETE OR UPDATE ON content.knowledge_publication
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();

CREATE TRIGGER knowledge_publication_terminal_insert BEFORE INSERT ON content.knowledge_publication
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();

CREATE TRIGGER knowledge_revision_immutable BEFORE DELETE OR UPDATE ON content.knowledge_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();

CREATE TRIGGER knowledge_revision_terminal_insert BEFORE INSERT ON content.knowledge_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();

CREATE TRIGGER knowledge_structure_change_immutable BEFORE DELETE OR UPDATE ON content.knowledge_structure_change
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();

CREATE TRIGGER knowledge_structure_change_terminal_insert BEFORE INSERT ON content.knowledge_structure_change
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();

CREATE TRIGGER knowledge_structure_page_immutable BEFORE DELETE OR UPDATE ON content.knowledge_structure_page
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();

CREATE TRIGGER knowledge_structure_page_terminal_insert BEFORE INSERT ON content.knowledge_structure_page
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();

CREATE TRIGGER knowledge_structure_revision_immutable BEFORE DELETE OR UPDATE ON content.knowledge_structure_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();

CREATE TRIGGER knowledge_structure_revision_terminal_insert BEFORE INSERT ON content.knowledge_structure_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();

CREATE TRIGGER knowledge_structure_root_immutable BEFORE DELETE OR UPDATE ON content.knowledge_structure_parent_root
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();

CREATE TRIGGER knowledge_structure_root_terminal_insert BEFORE INSERT ON content.knowledge_structure_parent_root
    FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();

CREATE TRIGGER manuscript_lifecycle BEFORE INSERT OR DELETE OR UPDATE ON content.manuscript
    FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript();

CREATE TRIGGER manuscript_publication_authority AFTER INSERT OR UPDATE OF visibility, security_revision, availability, author_erased, head_revision_id ON content.manuscript
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER manuscript_restriction_immutable BEFORE DELETE OR UPDATE ON content.manuscript_revision_restriction
    FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_restriction();

CREATE TRIGGER manuscript_restriction_publication_authority AFTER INSERT OR DELETE OR UPDATE ON content.manuscript_revision_restriction
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER manuscript_revision_immutable BEFORE INSERT OR DELETE OR UPDATE ON content.manuscript_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_revision();

CREATE TRIGGER manuscript_revision_publication_authority AFTER INSERT OR UPDATE ON content.manuscript_revision
    FOR EACH ROW EXECUTE FUNCTION content.bump_manuscript_revision_authority();

CREATE TRIGGER media_erasure_guard BEFORE INSERT OR DELETE OR UPDATE ON content.media
    FOR EACH ROW EXECUTE FUNCTION content.guard_media_erasure();

CREATE TRIGGER media_manuscript_guard BEFORE DELETE OR UPDATE ON content.media
    FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_media();

CREATE TRIGGER media_realm_claim_guard BEFORE DELETE OR UPDATE ON content.media
    FOR EACH ROW EXECUTE FUNCTION content.guard_realm_media_claim();

CREATE TRIGGER media_security_guard BEFORE UPDATE ON content.media
    FOR EACH ROW EXECUTE FUNCTION content.guard_media_security();

CREATE TRIGGER moderation_decision_publication_authority AFTER INSERT OR DELETE OR UPDATE ON content.moderation_decision
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER moderation_directory_registration AFTER INSERT OR DELETE OR UPDATE ON content.publication_policy
    FOR EACH ROW EXECUTE FUNCTION content.register_moderation_directory_reference();

CREATE TRIGGER operation_identity BEFORE INSERT OR DELETE OR UPDATE ON content.operation
    FOR EACH ROW EXECUTE FUNCTION content.guard_operation_identity();

CREATE TRIGGER post_erase_community_poll AFTER UPDATE OF availability, purge_started_at, author_erased ON content.post FOR EACH ROW WHEN (((new.reply_to_post_id IS NULL) AND ((new.author_erased AND (NOT old.author_erased)) OR ((new.availability = 'erased'::text) AND ((new.deleted_at IS NULL) OR (new.purge_started_at IS NOT NULL)) AND (NOT ((old.availability = 'erased'::text) AND ((old.deleted_at IS NULL) OR (old.purge_started_at IS NOT NULL)))))))) EXECUTE FUNCTION content.erase_community_poll_opening();

CREATE TRIGGER post_erasure_guard BEFORE DELETE OR UPDATE ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.guard_post_erasure();

CREATE TRIGGER post_identity BEFORE UPDATE ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'post_id', 'reply_to_post_id', 'author_account_id', 'created_at');

CREATE TRIGGER post_publication_authority AFTER INSERT OR DELETE OR UPDATE OF visibility, security_revision, availability, author_erased, author_account_id, thread_id, head_revision_id, reply_to_post_id ON content.post
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER post_refresh_community_poll_directory AFTER UPDATE OF visibility, availability, author_erased ON content.post FOR EACH ROW WHEN (((new.reply_to_post_id IS NULL) AND ((new.visibility IS DISTINCT FROM old.visibility) OR (new.availability IS DISTINCT FROM old.availability) OR (new.author_erased IS DISTINCT FROM old.author_erased)))) EXECUTE FUNCTION content.refresh_community_poll_directory();

CREATE TRIGGER post_restored_hosted_locator BEFORE UPDATE OF availability ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.mark_restored_hosted_locator_pending();

CREATE TRIGGER protected_work_placement_guard BEFORE INSERT OR DELETE OR UPDATE ON content.protected_work_placement
    FOR EACH ROW EXECUTE FUNCTION content.guard_protected_work_placement();

CREATE TRIGGER protected_work_release_source_consent_guard BEFORE INSERT OR UPDATE ON content.protected_work_release_source_consent
    FOR EACH ROW EXECUTE FUNCTION content.guard_protected_work_release_source_consent();

CREATE TRIGGER reaction_count_identity BEFORE UPDATE ON content.reaction_count
    FOR EACH ROW EXECUTE FUNCTION content.guard_reaction_count();

CREATE TRIGGER reaction_liked_version AFTER INSERT OR DELETE OR UPDATE ON content.reaction
    FOR EACH ROW EXECUTE FUNCTION content.bump_reaction_liked_version();

CREATE TRIGGER reaction_total_identity BEFORE UPDATE ON content.reaction_total
    FOR EACH ROW EXECUTE FUNCTION content.guard_reaction_total();

CREATE TRIGGER report_immutable BEFORE DELETE OR UPDATE ON content.report
    FOR EACH ROW EXECUTE FUNCTION content.guard_report();

CREATE TRIGGER review_census_board_source AFTER INSERT OR DELETE OR UPDATE OF route, board_id, realm_id, purpose, visibility, security_revision ON content.publication_policy
    FOR EACH ROW EXECUTE FUNCTION content.advance_review_census_source_frontier();

CREATE TRIGGER review_census_dependency_source AFTER INSERT OR DELETE OR UPDATE ON content.review_discovery_dependency
    FOR EACH ROW EXECUTE FUNCTION content.advance_review_census_source_frontier();

CREATE TRIGGER review_census_post_source AFTER INSERT OR DELETE OR UPDATE OF route, thread_id, post_id, head_revision_id, security_revision, availability, visibility, deleted_at ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.advance_review_census_source_frontier();

CREATE TRIGGER review_census_thread_source AFTER INSERT OR DELETE OR UPDATE OF route, thread_id, kind, author_account_id, board_id, review_subject_id, title, security_revision, first_post_id, review_live, availability, visibility ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.advance_review_census_source_frontier();

CREATE TRIGGER review_discovery_dependencies AFTER INSERT OR UPDATE OF board_id, review_subject_id, first_post_id, author_account_id ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.record_review_discovery_dependencies();

-- The initial thread precedes both opening and revision. Observe the final head at
-- commit, including a released or reclaimed live slot in the same transaction.
CREATE CONSTRAINT TRIGGER review_question_live AFTER INSERT OR UPDATE OF review_live ON content.thread
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.kind='review')
    EXECUTE FUNCTION content.refresh_review_question_locator();

CREATE TRIGGER review_question_head AFTER UPDATE OF head_revision_id ON content.post
    FOR EACH ROW WHEN (NEW.reply_to_post_id IS NULL AND NEW.head_revision_id IS DISTINCT FROM OLD.head_revision_id)
    EXECUTE FUNCTION content.refresh_review_question_locator();

CREATE TRIGGER revision_disclosure_identity BEFORE DELETE OR UPDATE ON content.revision_disclosure
    FOR EACH ROW EXECUTE FUNCTION content.guard_revision_disclosure();

CREATE TRIGGER revision_disclosure_publication_authority AFTER INSERT OR DELETE OR UPDATE OF revoked_at ON content.revision_disclosure
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER revision_immutable BEFORE DELETE OR UPDATE ON content.revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_revision();

CREATE TRIGGER revision_publication_authority AFTER INSERT OR DELETE OR UPDATE OF availability, body, body_sha256, licence, subject_ids, board_id ON content.revision
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER revision_review_contract BEFORE INSERT ON content.revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_review_revision();

CREATE TRIGGER source_fence_identity BEFORE INSERT OR DELETE OR UPDATE ON content.source_fences
    FOR EACH ROW EXECUTE FUNCTION content.guard_source_fence();

CREATE TRIGGER source_fence_publication_authority AFTER INSERT OR DELETE OR UPDATE ON content.source_fences
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER subject_thread_identity BEFORE UPDATE ON content.subject_thread
    FOR EACH ROW EXECUTE FUNCTION content.guard_subject_thread();

CREATE TRIGGER thread_identity BEFORE UPDATE ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'author_account_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at', 'discussion_subject_id', 'publication_place_id', 'question', 'interactive_pilot', 'video_comment');

CREATE TRIGGER thread_publication_authority AFTER INSERT OR DELETE OR UPDATE OF visibility, security_revision, availability, board_id, first_post_id ON content.thread
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER thread_refresh_community_poll_directory AFTER UPDATE OF visibility, availability ON content.thread FOR EACH ROW WHEN (((new.kind = 'discussion'::text) AND ((new.visibility IS DISTINCT FROM old.visibility) OR (new.availability IS DISTINCT FROM old.availability)))) EXECUTE FUNCTION content.refresh_community_poll_directory();

CREATE TRIGGER thread_review_live BEFORE UPDATE ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.guard_review_thread();

-- Foreign keys

ALTER TABLE ONLY content.publication_watch_choice
    ADD CONSTRAINT publication_watch_choice_watch_fkey
    FOREIGN KEY (route, watcher_account_id, board_id)
    REFERENCES content.publication_watch(route, watcher_account_id, board_id) ON DELETE CASCADE;
ALTER TABLE content.authored_field_purge
    ADD CONSTRAINT authored_field_purge_route_document_id_fkey
    FOREIGN KEY (route, document_id)
    REFERENCES content.authored_field(route, id);

ALTER TABLE content.benchmark_entry
    ADD CONSTRAINT benchmark_entry_version_id_fkey
    FOREIGN KEY (version_id)
    REFERENCES content.benchmark_version(id) ON DELETE CASCADE;

ALTER TABLE content.benchmark_response
    ADD CONSTRAINT benchmark_response_version_id_fkey
    FOREIGN KEY (version_id)
    REFERENCES content.benchmark_version(id) ON DELETE CASCADE;

ALTER TABLE content.publication_policy
    ADD CONSTRAINT board_realm_fk
    FOREIGN KEY (route, realm_id)
    REFERENCES community.realm(route, realm_id);

ALTER TABLE content.publication_slow_actor
    ADD CONSTRAINT board_slow_actor_route_board_id_fkey
    FOREIGN KEY (route, board_id)
    REFERENCES content.publication_policy(route, board_id) ON DELETE CASCADE;

ALTER TABLE content.publication_slow_mode
    ADD CONSTRAINT board_slow_mode_route_board_id_fkey
    FOREIGN KEY (route, board_id)
    REFERENCES content.publication_policy(route, board_id) ON DELETE CASCADE;

ALTER TABLE content.publication_slow_permit
    ADD CONSTRAINT board_slow_permit_route_board_id_actor_key_fkey
    FOREIGN KEY (route, board_id, actor_key)
    REFERENCES content.publication_slow_actor(route, board_id, actor_key) ON DELETE CASCADE;

ALTER TABLE content.publication_slow_permit
    ADD CONSTRAINT board_slow_permit_route_board_id_fkey
    FOREIGN KEY (route, board_id)
    REFERENCES content.publication_policy(route, board_id) ON DELETE CASCADE;

ALTER TABLE content.community_poll_ballot
    ADD CONSTRAINT community_poll_ballot_route_thread_id_fkey
    FOREIGN KEY (route, thread_id)
    REFERENCES content.community_poll(route, thread_id);

ALTER TABLE content.community_poll_ballot
    ADD CONSTRAINT community_poll_ballot_route_thread_id_option_id_fkey
    FOREIGN KEY (route, thread_id, option_id)
    REFERENCES content.community_poll_option(route, thread_id, option_id);

ALTER TABLE content.community_poll_count
    ADD CONSTRAINT community_poll_count_route_thread_id_option_id_fkey
    FOREIGN KEY (route, thread_id, option_id)
    REFERENCES content.community_poll_option(route, thread_id, option_id);

ALTER TABLE content.community_poll_option
    ADD CONSTRAINT community_poll_option_route_thread_id_fkey
    FOREIGN KEY (route, thread_id)
    REFERENCES content.community_poll(route, thread_id);

ALTER TABLE content.community_poll
    ADD CONSTRAINT community_poll_route_thread_id_fkey
    FOREIGN KEY (route, thread_id)
    REFERENCES content.thread(route, thread_id);

ALTER TABLE content.conversation_activity_repair_frontier
    ADD CONSTRAINT conversation_activity_repair_frontier_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE content.conversation_subject
    ADD CONSTRAINT conversation_subject_public_id_fkey
    FOREIGN KEY (public_id)
    REFERENCES content.conversation(public_id) ON DELETE CASCADE;

ALTER TABLE content.edition_publication
    ADD CONSTRAINT edition_publication_route_edition_id_fkey
    FOREIGN KEY (route, edition_id)
    REFERENCES content.edition(route, edition_id);

ALTER TABLE content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_route_catalogue_id_head_revision_id_fkey
    FOREIGN KEY (route, catalogue_id, head_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_route_catalogue_id_manuscript_id_fkey
    FOREIGN KEY (route, catalogue_id, manuscript_id)
    REFERENCES content.manuscript(route, catalogue_id, document_id);

ALTER TABLE content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_route_catalogue_id_publication_id_fkey
    FOREIGN KEY (route, catalogue_id, publication_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_route_thread_id_catalogue_id_fkey
    FOREIGN KEY (route, thread_id, catalogue_id)
    REFERENCES content.post(route, thread_id, post_id);

ALTER TABLE content.hosted_chapter_language_binding
    ADD CONSTRAINT hosted_chapter_language_bindi_route_catalogue_id_occurrenc_fkey
    FOREIGN KEY (route, catalogue_id, occurrence_id, draft_start, language)
    REFERENCES content.hosted_chapter_language_key(route, catalogue_id, occurrence_id, draft_start, language) ON DELETE CASCADE;

ALTER TABLE content.hosted_chapter_language_key
    ADD CONSTRAINT hosted_chapter_language_key_route_catalogue_id_occurrence__fkey
    FOREIGN KEY (route, catalogue_id, occurrence_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_chapter_language_namespace
    ADD CONSTRAINT hosted_chapter_language_names_route_catalogue_id_publicati_fkey
    FOREIGN KEY (route, catalogue_id, publication_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_chapter_language_namespace
    ADD CONSTRAINT hosted_chapter_language_namesp_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_chapter_language_namespace
    ADD CONSTRAINT hosted_chapter_language_namespace_route_catalogue_id_fkey
    FOREIGN KEY (route, catalogue_id)
    REFERENCES content.hosted_catalogue(route, catalogue_id);

ALTER TABLE content.hosted_chapter_language_snapshot
    ADD CONSTRAINT hosted_chapter_language_snaps_route_catalogue_id_namespace_fkey
    FOREIGN KEY (route, catalogue_id, namespace_id)
    REFERENCES content.hosted_chapter_language_namespace(route, catalogue_id, namespace_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_chapter_language_snapshot
    ADD CONSTRAINT hosted_chapter_language_snaps_route_catalogue_id_occurrenc_fkey
    FOREIGN KEY (route, catalogue_id, occurrence_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_occurrence
    ADD CONSTRAINT hosted_occurrence_route_catalogue_id_document_id_fkey
    FOREIGN KEY (route, catalogue_id, document_id)
    REFERENCES content.manuscript(route, catalogue_id, document_id);

ALTER TABLE content.hosted_occurrence
    ADD CONSTRAINT hosted_occurrence_route_catalogue_id_fkey
    FOREIGN KEY (route, catalogue_id)
    REFERENCES content.hosted_catalogue(route, catalogue_id);

ALTER TABLE content.hosted_occurrence_state_version
    ADD CONSTRAINT hosted_occurrence_state_versi_route_catalogue_id_generatio_fkey
    FOREIGN KEY (route, catalogue_id, generation_id)
    REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);

ALTER TABLE content.hosted_occurrence_state_version
    ADD CONSTRAINT hosted_occurrence_state_versi_route_catalogue_id_occurrenc_fkey
    FOREIGN KEY (route, catalogue_id, occurrence_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_occurrence_state_version
    ADD CONSTRAINT hosted_occurrence_state_versi_route_catalogue_id_parent_oc_fkey
    FOREIGN KEY (route, catalogue_id, parent_occurrence_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_order_node_version
    ADD CONSTRAINT hosted_order_node_version_route_catalogue_id_generation_id_fkey
    FOREIGN KEY (route, catalogue_id, generation_id)
    REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);

ALTER TABLE content.hosted_order_node_version
    ADD CONSTRAINT hosted_order_node_version_route_catalogue_id_node_id_fkey
    FOREIGN KEY (route, catalogue_id, node_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_order_node_version
    ADD CONSTRAINT hosted_order_node_version_route_catalogue_id_tree_parent_i_fkey
    FOREIGN KEY (route, catalogue_id, tree_parent_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_post_subject
    ADD CONSTRAINT hosted_post_subject_route_thread_id_fkey
    FOREIGN KEY (route, thread_id)
    REFERENCES content.thread(route, thread_id);

ALTER TABLE content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activatio_route_catalogue_id_expected__fkey1
    FOREIGN KEY (route, catalogue_id, expected_publication_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_publication_activation_vector
    ADD CONSTRAINT hosted_publication_activation__route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_activation(route, catalogue_id, stage_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_expected__fkey
    FOREIGN KEY (route, catalogue_id, expected_head_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_publicati_fkey
    FOREIGN KEY (route, catalogue_id, publication_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_source_re_fkey
    FOREIGN KEY (route, catalogue_id, source_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_publication_activation_dependency
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_stage_id__fkey
    FOREIGN KEY (route, catalogue_id, stage_id, pass_id, home_no)
    REFERENCES content.hosted_publication_activation_vector(route, catalogue_id, stage_id, pass_id, home_no);

ALTER TABLE content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_version_release_candidate(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_activation_dependency
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_stage_id_fkey1
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_activation(route, catalogue_id, stage_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_publication_activation_vector
    ADD CONSTRAINT hosted_publication_activation_vector_home_no_fkey
    FOREIGN KEY (home_no)
    REFERENCES core.publication_authority_epoch(home_no);

ALTER TABLE content.hosted_publication_language_target
    ADD CONSTRAINT hosted_publication_language__route_catalogue_id_stage_id__fkey1
    FOREIGN KEY (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256)
    REFERENCES content.hosted_publication_staging_target(route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256);

ALTER TABLE content.hosted_publication_language_progress
    ADD CONSTRAINT hosted_publication_language_pr_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_publication_language_target
    ADD CONSTRAINT hosted_publication_language_t_route_catalogue_id_stage_id__fkey
    FOREIGN KEY (route, catalogue_id, stage_id, occurrence_id)
    REFERENCES content.hosted_publication_staging_candidate(route, catalogue_id, stage_id, occurrence_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_publication_retention_issue
    ADD CONSTRAINT hosted_publication_retention__route_catalogue_id_source_re_fkey
    FOREIGN KEY (route, catalogue_id, source_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_publication_retention_issue
    ADD CONSTRAINT hosted_publication_retention_i_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_retention_pending(route, catalogue_id, stage_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_publication_retention_pending
    ADD CONSTRAINT hosted_publication_retention_p_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_staging_batch
    ADD CONSTRAINT hosted_publication_staging_bat_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_staging_candidate
    ADD CONSTRAINT hosted_publication_staging_ca_route_catalogue_id_occurrenc_fkey
    FOREIGN KEY (route, catalogue_id, occurrence_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_publication_staging_candidate
    ADD CONSTRAINT hosted_publication_staging_ca_route_catalogue_id_stage_id__fkey
    FOREIGN KEY (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256)
    REFERENCES content.hosted_publication_staging_target(route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256);

ALTER TABLE content.hosted_publication_staging_candidate
    ADD CONSTRAINT hosted_publication_staging_can_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_staging_cleanup_step
    ADD CONSTRAINT hosted_publication_staging_cl_route_catalogue_id_stage_id_fkey1
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging_cleanup(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_staging_cleanup
    ADD CONSTRAINT hosted_publication_staging_cle_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_staging_input
    ADD CONSTRAINT hosted_publication_staging_inp_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_ordered_source_fkey
    FOREIGN KEY (route, catalogue_id, source_revision_id, source_ordered_generation_id, source_ordered_sequence)
    REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id, generation_id, sequence);

ALTER TABLE content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_route_catalogue_id_expected_hea_fkey
    FOREIGN KEY (route, catalogue_id, expected_head_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_route_catalogue_id_expected_pub_fkey
    FOREIGN KEY (route, catalogue_id, expected_publication_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_route_catalogue_id_fkey
    FOREIGN KEY (route, catalogue_id)
    REFERENCES content.hosted_catalogue(route, catalogue_id);

ALTER TABLE content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_route_catalogue_id_source_revis_fkey
    FOREIGN KEY (route, catalogue_id, source_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_publication_staging_seal
    ADD CONSTRAINT hosted_publication_staging_sea_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_staging_step
    ADD CONSTRAINT hosted_publication_staging_ste_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_publication_staging_target
    ADD CONSTRAINT hosted_publication_staging_tar_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_chapter_release
    ADD CONSTRAINT hosted_release_candidate_fk
    FOREIGN KEY (route, catalogue_id, candidate_generation_id, occurrence_id, candidate_sequence)
    REFERENCES content.hosted_occurrence_state_version(route, catalogue_id, generation_id, occurrence_id, sequence) ON DELETE CASCADE;

ALTER TABLE content.hosted_chapter_release
    ADD CONSTRAINT hosted_release_language_fk
    FOREIGN KEY (route, catalogue_id, namespace_id, occurrence_id, language)
    REFERENCES content.hosted_chapter_language_snapshot(route, catalogue_id, namespace_id, occurrence_id, language) ON DELETE CASCADE;

ALTER TABLE content.hosted_chapter_release
    ADD CONSTRAINT hosted_release_occurrence_fk
    FOREIGN KEY (route, catalogue_id, occurrence_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_chapter_release
    ADD CONSTRAINT hosted_release_publication_fk
    FOREIGN KEY (route, catalogue_id, first_publication_id)
    REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_serial_start
    ADD CONSTRAINT hosted_serial_start_publication_fk
    FOREIGN KEY (route, catalogue_id, publication_id)
    REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_serial_start
    ADD CONSTRAINT hosted_serial_start_release_fk
    FOREIGN KEY (route, catalogue_id, set_id, language, occurrence_id)
    REFERENCES content.hosted_chapter_release(route, catalogue_id, set_id, language, occurrence_id) ON DELETE CASCADE;

ALTER TABLE content.hosted_sibling_root_version
    ADD CONSTRAINT hosted_sibling_root_version_route_catalogue_id_generation__fkey
    FOREIGN KEY (route, catalogue_id, generation_id)
    REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);

ALTER TABLE content.hosted_sibling_root_version
    ADD CONSTRAINT hosted_sibling_root_version_route_catalogue_id_parent_id_fkey
    FOREIGN KEY (route, catalogue_id, parent_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_sibling_root_version
    ADD CONSTRAINT hosted_sibling_root_version_route_catalogue_id_root_node_i_fkey
    FOREIGN KEY (route, catalogue_id, root_node_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_structure_revision
    ADD CONSTRAINT hosted_structure_revision_ordered_snapshot_fkey
    FOREIGN KEY (route, catalogue_id, revision_id)
    REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.hosted_structure_revision
    ADD CONSTRAINT hosted_structure_revision_route_catalogue_id_fkey
    FOREIGN KEY (route, catalogue_id)
    REFERENCES content.hosted_catalogue(route, catalogue_id);

ALTER TABLE content.hosted_structure_revision
    ADD CONSTRAINT hosted_structure_revision_route_catalogue_id_source_revisi_fkey
    FOREIGN KEY (route, catalogue_id, source_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_tree_generation
    ADD CONSTRAINT hosted_tree_generation_route_catalogue_id_fkey
    FOREIGN KEY (route, catalogue_id)
    REFERENCES content.hosted_catalogue(route, catalogue_id);

ALTER TABLE content.hosted_tree_snapshot_version
    ADD CONSTRAINT hosted_tree_snapshot_version_route_catalogue_id_chapter_ro_fkey
    FOREIGN KEY (route, catalogue_id, chapter_root_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_tree_snapshot_version
    ADD CONSTRAINT hosted_tree_snapshot_version_route_catalogue_id_generation_fkey
    FOREIGN KEY (route, catalogue_id, generation_id)
    REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);

ALTER TABLE content.hosted_tree_snapshot_version
    ADD CONSTRAINT hosted_tree_snapshot_version_route_catalogue_id_preorder_r_fkey
    FOREIGN KEY (route, catalogue_id, preorder_root_id)
    REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);

ALTER TABLE content.hosted_version_candidate_cleanup_step
    ADD CONSTRAINT hosted_version_candidate_clea_route_catalogue_id_stage_id_fkey1
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_version_candidate_cleanup(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_version_candidate_cleanup
    ADD CONSTRAINT hosted_version_candidate_clean_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candi_route_catalogue_id_expected__fkey1
    FOREIGN KEY (route, catalogue_id, expected_publication_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_expected__fkey
    FOREIGN KEY (route, catalogue_id, expected_head_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_generatio_fkey
    FOREIGN KEY (route, catalogue_id, generation_id)
    REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);

ALTER TABLE content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_source_re_fkey
    FOREIGN KEY (route, catalogue_id, source_revision_id)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);

ALTER TABLE content.hosted_version_release_candidate_page
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_stage_id_fkey1
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_version_release_candidate(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candida_route_catalogue_id_stage_id_fkey
    FOREIGN KEY (route, catalogue_id, stage_id)
    REFERENCES content.hosted_publication_staging_seal(route, catalogue_id, stage_id);

ALTER TABLE content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_generation_kind_fkey
    FOREIGN KEY (route, catalogue_id, generation_id, generation_kind)
    REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id, generation_kind);

ALTER TABLE content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_route_catalogue_id_revision_id_rev_fkey
    FOREIGN KEY (route, catalogue_id, revision_id, revision_kind)
    REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id, kind);

ALTER TABLE content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_snapshot_fkey
    FOREIGN KEY (route, catalogue_id, generation_id, sequence)
    REFERENCES content.hosted_tree_snapshot_version(route, catalogue_id, generation_id, sequence);

ALTER TABLE content.knowledge_document
    ADD CONSTRAINT knowledge_document_current_publication_fk
    FOREIGN KEY (route, document_id, current_publication_id)
    REFERENCES content.knowledge_publication(route, document_id, publication_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.knowledge_document
    ADD CONSTRAINT knowledge_document_head_revision_fk
    FOREIGN KEY (route, document_id, head_revision_id)
    REFERENCES content.knowledge_revision(route, document_id, revision_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.knowledge_document
    ADD CONSTRAINT knowledge_document_notebook_fk
    FOREIGN KEY (route, notebook_id)
    REFERENCES content.knowledge_notebook(route, notebook_id);

ALTER TABLE content.knowledge_lifecycle_frontier
    ADD CONSTRAINT knowledge_lifecycle_frontier_route_notebook_id_root_docume_fkey
    FOREIGN KEY (route, notebook_id, root_document_id)
    REFERENCES content.knowledge_lifecycle_restore(route, notebook_id, root_document_id) ON DELETE CASCADE;

ALTER TABLE content.knowledge_lifecycle_restore
    ADD CONSTRAINT knowledge_lifecycle_restore_route_notebook_id_root_documen_fkey
    FOREIGN KEY (route, notebook_id, root_document_id)
    REFERENCES content.knowledge_document(route, notebook_id, document_id) ON DELETE CASCADE;

ALTER TABLE content.knowledge_notebook
    ADD CONSTRAINT knowledge_notebook_structure_revision_fk
    FOREIGN KEY (route, notebook_id, structure_revision_id)
    REFERENCES content.knowledge_structure_revision(route, notebook_id, revision_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_document_fk
    FOREIGN KEY (route, notebook_id, document_id)
    REFERENCES content.knowledge_document(route, notebook_id, document_id);

ALTER TABLE content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_notebook_fk
    FOREIGN KEY (route, notebook_id)
    REFERENCES content.knowledge_notebook(route, notebook_id);

ALTER TABLE content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_parent_fk
    FOREIGN KEY (route, notebook_id, parent_id)
    REFERENCES content.knowledge_placement(route, notebook_id, placement_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.knowledge_publication
    ADD CONSTRAINT knowledge_publication_document_fk
    FOREIGN KEY (route, document_id)
    REFERENCES content.knowledge_document(route, document_id);

ALTER TABLE content.knowledge_publication
    ADD CONSTRAINT knowledge_publication_revision_fk
    FOREIGN KEY (route, document_id, revision_id)
    REFERENCES content.knowledge_revision(route, document_id, revision_id);

ALTER TABLE content.knowledge_publication_selection
    ADD CONSTRAINT knowledge_publication_selection_publication_fk
    FOREIGN KEY (route, document_id, lifecycle_generation, revision_id, publication_id)
    REFERENCES content.knowledge_publication(route, document_id, lifecycle_generation, revision_id, publication_id);

ALTER TABLE content.knowledge_revision
    ADD CONSTRAINT knowledge_revision_route_document_id_fkey
    FOREIGN KEY (route, document_id)
    REFERENCES content.knowledge_document(route, document_id);

ALTER TABLE content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_route_notebook_id_parent_id_fkey
    FOREIGN KEY (route, notebook_id, parent_id)
    REFERENCES content.knowledge_placement(route, notebook_id, placement_id);

ALTER TABLE content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_route_notebook_id_placement_id_fkey
    FOREIGN KEY (route, notebook_id, placement_id)
    REFERENCES content.knowledge_placement(route, notebook_id, placement_id);

ALTER TABLE content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_route_notebook_id_previous_pare_fkey
    FOREIGN KEY (route, notebook_id, previous_parent_id)
    REFERENCES content.knowledge_placement(route, notebook_id, placement_id);

ALTER TABLE content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_route_notebook_id_revision_numb_fkey
    FOREIGN KEY (route, notebook_id, revision_number)
    REFERENCES content.knowledge_structure_revision(route, notebook_id, revision_number);

ALTER TABLE content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_document_id_fkey
    FOREIGN KEY (route, notebook_id, document_id)
    REFERENCES content.knowledge_document(route, notebook_id, document_id);

ALTER TABLE content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_left_page_id_fkey
    FOREIGN KEY (route, notebook_id, left_page_id)
    REFERENCES content.knowledge_structure_page(route, notebook_id, page_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_parent_id_fkey
    FOREIGN KEY (route, notebook_id, parent_id)
    REFERENCES content.knowledge_placement(route, notebook_id, placement_id);

ALTER TABLE content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_placement_id_fkey
    FOREIGN KEY (route, notebook_id, placement_id)
    REFERENCES content.knowledge_placement(route, notebook_id, placement_id);

ALTER TABLE content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_right_page_id_fkey
    FOREIGN KEY (route, notebook_id, right_page_id)
    REFERENCES content.knowledge_structure_page(route, notebook_id, page_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.knowledge_structure_parent_root
    ADD CONSTRAINT knowledge_structure_parent_ro_route_notebook_id_revision_n_fkey
    FOREIGN KEY (route, notebook_id, revision_number)
    REFERENCES content.knowledge_structure_revision(route, notebook_id, revision_number);

ALTER TABLE content.knowledge_structure_parent_root
    ADD CONSTRAINT knowledge_structure_parent_ro_route_notebook_id_root_page__fkey
    FOREIGN KEY (route, notebook_id, root_page_id)
    REFERENCES content.knowledge_structure_page(route, notebook_id, page_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.knowledge_structure_parent_root
    ADD CONSTRAINT knowledge_structure_parent_roo_route_notebook_id_parent_id_fkey
    FOREIGN KEY (route, notebook_id, parent_id)
    REFERENCES content.knowledge_placement(route, notebook_id, placement_id);

ALTER TABLE content.knowledge_structure_revision
    ADD CONSTRAINT knowledge_structure_revision_notebook_fk
    FOREIGN KEY (route, notebook_id)
    REFERENCES content.knowledge_notebook(route, notebook_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.manuscript
    ADD CONSTRAINT manuscript_head_fk
    FOREIGN KEY (route, catalogue_id, document_id, head_revision_id)
    REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.manuscript
    ADD CONSTRAINT manuscript_published_fk
    FOREIGN KEY (route, catalogue_id, document_id, published_revision_id)
    REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id);

ALTER TABLE content.manuscript_revision_restriction
    ADD CONSTRAINT manuscript_revision_restricti_route_catalogue_id_document__fkey
    FOREIGN KEY (route, catalogue_id, document_id, revision_id)
    REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id);

ALTER TABLE content.manuscript_revision_restriction
    ADD CONSTRAINT manuscript_revision_restricti_route_decision_id_document_i_fkey
    FOREIGN KEY (route, decision_id, document_id, revision_id)
    REFERENCES content.moderation_decision(route, decision_id, manuscript_id, manuscript_revision_id);

ALTER TABLE content.manuscript_revision_restriction
    ADD CONSTRAINT manuscript_revision_restriction_route_decision_id_fkey
    FOREIGN KEY (route, decision_id)
    REFERENCES content.moderation_decision(route, decision_id);

ALTER TABLE content.manuscript_revision
    ADD CONSTRAINT manuscript_revision_route_catalogue_id_document_id_fkey
    FOREIGN KEY (route, catalogue_id, document_id)
    REFERENCES content.manuscript(route, catalogue_id, document_id);

ALTER TABLE content.manuscript
    ADD CONSTRAINT manuscript_route_catalogue_id_fkey
    FOREIGN KEY (route, catalogue_id)
    REFERENCES content.manuscript(route, document_id);

ALTER TABLE content.manuscript
    ADD CONSTRAINT manuscript_withdrawal_fk
    FOREIGN KEY (route, catalogue_id, document_id, copy_source_revision_id)
    REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id);

ALTER TABLE content.media
    ADD CONSTRAINT media_manuscript_claim_fk
    FOREIGN KEY (route, container_id, claimed_document_id)
    REFERENCES content.manuscript(route, catalogue_id, document_id);

ALTER TABLE content.media_variant
    ADD CONSTRAINT media_variant_route_media_id_fkey
    FOREIGN KEY (route, media_id)
    REFERENCES content.media(route, media_id) ON DELETE CASCADE;

ALTER TABLE content.moderation_appeal
    ADD CONSTRAINT moderation_appeal_route_decision_id_fkey
    FOREIGN KEY (route, decision_id)
    REFERENCES content.moderation_decision(route, decision_id);

ALTER TABLE content.moderation_appeal
    ADD CONSTRAINT moderation_appeal_route_decision_id_manuscript_id_fkey
    FOREIGN KEY (route, decision_id, manuscript_id)
    REFERENCES content.moderation_decision(route, decision_id, manuscript_id);

ALTER TABLE content.moderation_decision
    ADD CONSTRAINT moderation_decision_revision_fk
    FOREIGN KEY (route, revision_id)
    REFERENCES content.revision(route, revision_id);

ALTER TABLE content.moderation_decision
    ADD CONSTRAINT moderation_decision_route_manuscript_id_fkey
    FOREIGN KEY (route, manuscript_id)
    REFERENCES content.manuscript(route, document_id);

ALTER TABLE content.moderation_decision
    ADD CONSTRAINT moderation_decision_route_manuscript_revision_id_fkey
    FOREIGN KEY (route, manuscript_revision_id)
    REFERENCES content.manuscript_revision(route, revision_id);

ALTER TABLE content.notice_ack
    ADD CONSTRAINT notice_ack_route_notice_id_fkey
    FOREIGN KEY (route, notice_id)
    REFERENCES content.notice(route, notice_id) ON DELETE CASCADE;

ALTER TABLE content.post
    ADD CONSTRAINT post_head_revision_fk
    FOREIGN KEY (route, thread_id, post_id, head_revision_id)
    REFERENCES content.revision(route, thread_id, post_id, revision_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE content.post_revision_restriction
    ADD CONSTRAINT post_revision_restriction_route_decision_id_revision_id_po_fkey
    FOREIGN KEY (route, decision_id, revision_id, post_id)
    REFERENCES content.moderation_decision(route, decision_id, revision_id, target_id);

ALTER TABLE content.post_revision_restriction
    ADD CONSTRAINT post_revision_restriction_route_thread_id_post_id_revision_fkey
    FOREIGN KEY (route, thread_id, post_id, revision_id)
    REFERENCES content.revision(route, thread_id, post_id, revision_id);

ALTER TABLE content.post
    ADD CONSTRAINT post_route_thread_id_fkey
    FOREIGN KEY (route, thread_id)
    REFERENCES content.thread(route, thread_id);

ALTER TABLE content.post
    ADD CONSTRAINT post_route_thread_id_reply_to_post_id_fkey
    FOREIGN KEY (route, thread_id, reply_to_post_id)
    REFERENCES content.post(route, thread_id, post_id);

ALTER TABLE content.protected_work_release_source_consent
    ADD CONSTRAINT protected_work_release_source_consent_revision_fkey
    FOREIGN KEY (route, revision_id)
    REFERENCES content.revision(route, revision_id) ON DELETE CASCADE;

ALTER TABLE content.realm_discovery_contribution
    ADD CONSTRAINT realm_discovery_contribution_route_thread_id_fkey
    FOREIGN KEY (route, thread_id)
    REFERENCES content.thread(route, thread_id);

ALTER TABLE content.report_triage
    ADD CONSTRAINT report_triage_route_report_id_fkey
    FOREIGN KEY (route, report_id)
    REFERENCES content.report(route, report_id);

ALTER TABLE content.review_census_contribution
    ADD CONSTRAINT review_census_contribution_route_thread_id_source_version_fkey
    FOREIGN KEY (route, thread_id, source_version)
    REFERENCES content.review_census_episode(route, thread_id, source_version);

ALTER TABLE content.revision
    ADD CONSTRAINT revision_route_thread_id_post_id_fkey
    FOREIGN KEY (route, thread_id, post_id)
    REFERENCES content.post(route, thread_id, post_id);

ALTER TABLE content.thread
    ADD CONSTRAINT thread_accepted_answer_revision_fk
    FOREIGN KEY (route, thread_id, accepted_answer_post_id, accepted_answer_revision_id)
    REFERENCES content.revision(route, thread_id, post_id, revision_id);

ALTER TABLE content.thread
    ADD CONSTRAINT thread_first_post_fk
    FOREIGN KEY (route, thread_id, first_post_id)
    REFERENCES content.post(route, thread_id, post_id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE content.knowledge_document_subject (
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    document_id uuid NOT NULL
);

ALTER TABLE ONLY content.knowledge_document_subject
    ADD CONSTRAINT knowledge_document_subject_pkey PRIMARY KEY (route, owner_account_id, subject_id, document_id);

CREATE INDEX knowledge_document_subject_source ON content.knowledge_document_subject USING btree (route, document_id);

ALTER TABLE ONLY content.knowledge_document_subject
    ADD CONSTRAINT knowledge_document_subject_source_fk FOREIGN KEY (route, document_id) REFERENCES content.knowledge_document(route, document_id) ON DELETE CASCADE;

CREATE FUNCTION content.sync_knowledge_subjects() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Creation writes the document first. Later revisions become current on the head update.
  IF TG_OP='INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM content.knowledge_document d
      WHERE d.route=NEW.route AND d.document_id=NEW.document_id AND d.head_revision_id=NEW.revision_id)
    THEN RETURN NULL; END IF;
  ELSE
    DELETE FROM content.knowledge_document_subject WHERE route=NEW.route AND document_id=NEW.document_id;
  END IF;
  INSERT INTO content.knowledge_document_subject(route,owner_account_id,subject_id,document_id)
    SELECT d.route,n.owner_account_id,link.subject_id,d.document_id
    FROM content.knowledge_document d
    JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
    JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
    CROSS JOIN LATERAL unnest(r.subject_ids) link(subject_id)
    WHERE d.route=NEW.route AND d.document_id=NEW.document_id AND NOT d.account_erased AND NOT n.account_erased
      AND d.purge_started_at IS NULL AND NOT d.purge_completed
    ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;

CREATE TRIGGER sync_knowledge_subjects_head AFTER UPDATE OF head_revision_id, account_erased, purge_started_at, purge_completed, notebook_id ON content.knowledge_document FOR EACH ROW EXECUTE FUNCTION content.sync_knowledge_subjects();

CREATE TRIGGER sync_knowledge_subjects_initial AFTER INSERT ON content.knowledge_revision FOR EACH ROW EXECUTE FUNCTION content.sync_knowledge_subjects();

-- Publisher identities and their enabled products share the owner's routed home.
CREATE TABLE content.page (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    page_id uuid NOT NULL CHECK (route=get_byte(uuid_send(page_id),10)*256+get_byte(uuid_send(page_id),11)),
    owner_id uuid NOT NULL CHECK (route=get_byte(uuid_send(owner_id),10)*256+get_byte(uuid_send(owner_id),11)),
    version_id uuid NOT NULL,
    publication_version_id uuid NOT NULL,
    settings jsonb NOT NULL CHECK (jsonb_typeof(settings)='object' AND settings->>'visibility' IN ('public','unlisted','private')),
    theme jsonb NOT NULL CHECK (jsonb_typeof(theme)='object'),
    classification jsonb NOT NULL DEFAULT '{"revision":0,"fields":[]}' CHECK (jsonb_typeof(classification)='object'),
    created_at timestamptz(3) NOT NULL,
    updated_at timestamptz(3) NOT NULL,
    deleted_at timestamptz(3),
    PRIMARY KEY (route,page_id)
);
CREATE INDEX page_owner ON content.page (route,owner_id,page_id);

-- At most one owner and 32 direct grants. A grant can name an organization account.
CREATE TABLE content.page_team (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL CHECK (role IN ('owner','admin','editor','author','designer','analyst')),
    deleted boolean NOT NULL DEFAULT false,
    PRIMARY KEY (route,page_id,account_id),
    FOREIGN KEY (route,page_id) REFERENCES content.page (route,page_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX page_single_owner ON content.page_team (route,page_id) WHERE role='owner';
CREATE INDEX page_team_inventory ON content.page_team (account_id,deleted,page_id DESC) INCLUDE (route);
CREATE INDEX page_team_member_erasure ON content.page_team (account_id,route,page_id) WHERE role<>'owner';

-- The Page owns the address. A withdrawn or trashed article keeps it for restoration.
CREATE TABLE content.blog_article (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    article_id uuid NOT NULL CHECK (route = get_byte(uuid_send(article_id),10)*256 + get_byte(uuid_send(article_id),11)),
    author_id uuid,
    kind text NOT NULL CHECK (kind IN ('article','page')),
    language text NOT NULL,
    slug text NOT NULL,
    head_revision_id uuid NOT NULL,
    version_id uuid NOT NULL,
    created_at timestamptz(3) NOT NULL CHECK (isfinite(created_at)),
    updated_at timestamptz(3) NOT NULL CHECK (isfinite(updated_at)),
    removed_at timestamptz(3) CHECK (isfinite(removed_at)),
    removed boolean GENERATED ALWAYS AS (removed_at IS NOT NULL) STORED,
    PRIMARY KEY (route,page_id,article_id),
    UNIQUE (route,article_id),
    UNIQUE (route,page_id,slug),
    FOREIGN KEY (route,page_id) REFERENCES content.page(route,page_id)
);
CREATE INDEX blog_article_desk ON content.blog_article
    (route,page_id,removed,updated_at DESC,article_id DESC);
CREATE INDEX blog_article_author_desk ON content.blog_article
    (author_id,route,page_id,removed,updated_at DESC,article_id DESC);

CREATE TABLE content.blog_revision (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    article_id uuid NOT NULL,
    revision_id uuid NOT NULL CHECK (route = get_byte(uuid_send(revision_id),10)*256 + get_byte(uuid_send(revision_id),11)),
    editor_id uuid,
    created_at timestamptz(3) NOT NULL CHECK (isfinite(created_at)),
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 256),
    summary text NOT NULL CHECK (char_length(summary) <= 1024),
    canonical_bytes bytea NOT NULL CHECK (octet_length(canonical_bytes) BETWEEN 1 AND 2097152),
    body_sha256 bytea NOT NULL CHECK (octet_length(body_sha256) = 32),
    search_text text NOT NULL,
    licence text NOT NULL,
    subject_ids uuid[] NOT NULL CHECK (cardinality(subject_ids) <= 64),
    media_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(media_ids) <= 32),
    comments_enabled boolean NOT NULL,
    cover_url text,
    byline text,
    original_date timestamptz(3) CHECK (isfinite(original_date)),
    filing jsonb NOT NULL,
    PRIMARY KEY (route,page_id,article_id,revision_id),
    FOREIGN KEY (route,page_id,article_id) REFERENCES content.blog_article(route,page_id,article_id)
);
ALTER TABLE content.blog_article ADD CONSTRAINT blog_article_head
    FOREIGN KEY (route,page_id,article_id,head_revision_id)
    REFERENCES content.blog_revision(route,page_id,article_id,revision_id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX blog_revision_history ON content.blog_revision
    (route,page_id,article_id,created_at DESC,revision_id DESC);
CREATE INDEX blog_revision_editor ON content.blog_revision
    (editor_id,route,page_id,article_id,revision_id);

-- An open release and at most one predecessor ending at its start. The interval
-- pins an exact revision even if the team edits it again before it goes live.
CREATE TABLE content.blog_release (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    article_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    starts_at timestamptz(3) NOT NULL CHECK (isfinite(starts_at)),
    ends_at timestamptz(3) CHECK (isfinite(ends_at) AND ends_at > starts_at),
    published_at timestamptz(3) NOT NULL CHECK (isfinite(published_at) AND published_at <= starts_at),
    visibility text NOT NULL CHECK (visibility IN ('public','unlisted')),
    choices uuid[] NOT NULL,
    PRIMARY KEY (route,page_id,article_id,starts_at),
    FOREIGN KEY (route,page_id,article_id,revision_id)
        REFERENCES content.blog_revision(route,page_id,article_id,revision_id)
);
CREATE UNIQUE INDEX blog_release_slots ON content.blog_release
    (route,page_id,article_id,(ends_at IS NULL));
CREATE INDEX blog_release_stamp ON content.blog_release
    (route,page_id,starts_at DESC,article_id DESC);
CREATE INDEX blog_release_entries ON content.blog_release
    (route,page_id,published_at DESC,article_id DESC,starts_at DESC) WHERE visibility='public';

-- Only terminal account erasure can change the stored record of a selection.
CREATE FUNCTION content.guard_blog_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE redacted content.blog_revision%ROWTYPE;
BEGIN
  IF TG_OP='DELETE' AND EXISTS (
    SELECT FROM content.page p JOIN content.erasure_fence f ON f.route=p.route AND f.account_id=p.owner_id
    WHERE p.route=OLD.route AND p.page_id=OLD.page_id AND f.closed_at IS NOT NULL
  ) THEN RETURN OLD; END IF;
  IF TG_OP='UPDATE' AND OLD.editor_id IS NOT NULL AND EXISTS (
    SELECT FROM content.erasure_fence f
    WHERE f.route=get_byte(uuid_send(OLD.editor_id),10)*256+get_byte(uuid_send(OLD.editor_id),11)
      AND f.account_id=OLD.editor_id AND f.closed_at IS NOT NULL
  ) THEN
    redacted := OLD;
    redacted.editor_id := NULL;
    redacted.byline := NULL;
    IF NEW IS NOT DISTINCT FROM redacted THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Article revisions are immutable until account erasure' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER blog_revision_immutable BEFORE DELETE OR UPDATE ON content.blog_revision
    FOR EACH ROW EXECUTE FUNCTION content.guard_blog_revision();

CREATE TABLE content.blog_comment (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    article_id uuid NOT NULL,
    comment_id uuid NOT NULL,
    author_id uuid NOT NULL,
    parent_id uuid,
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    created_at timestamptz(3) NOT NULL,
    hidden boolean NOT NULL DEFAULT false,
    PRIMARY KEY (route, page_id, comment_id),
    FOREIGN KEY (route, page_id, article_id) REFERENCES content.blog_article (route, page_id, article_id),
    CHECK (parent_id IS DISTINCT FROM comment_id)
);

-- A parent ID is a reference only. Parent removal never rewrites or deletes another author's replies.
CREATE INDEX blog_comment_visible ON content.blog_comment
    (route, page_id, article_id, created_at DESC, comment_id DESC) WHERE NOT hidden;
CREATE INDEX blog_comment_moderation ON content.blog_comment
    (route, page_id, created_at DESC, comment_id DESC);
CREATE INDEX blog_comment_author ON content.blog_comment (author_id, route, page_id, comment_id);
CREATE INDEX blog_comment_article ON content.blog_comment (route, page_id, article_id);

-- Share writes across 32 rows per Page. Reads do not count growing comment ranges.
CREATE TABLE content.page_engagement (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    shard smallint NOT NULL CHECK (shard BETWEEN 0 AND 31),
    comments bigint NOT NULL DEFAULT 0 CHECK (comments >= 0),
    PRIMARY KEY (route, page_id, shard),
    FOREIGN KEY (route, page_id) REFERENCES content.page (route, page_id) ON DELETE CASCADE
);

-- Normal changes and bounded erasure update the same counters in their source transaction.
CREATE FUNCTION content.adjust_page_engagement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    home integer := COALESCE(NEW.route, OLD.route);
    page_key uuid := COALESCE(NEW.page_id, OLD.page_id);
    bucket smallint := get_byte(uuid_send(COALESCE(NEW.comment_id, OLD.comment_id)), 15) % 32;
    visible_delta integer := 0;
BEGIN
    IF TG_OP <> 'DELETE' THEN
        visible_delta := (NOT NEW.hidden)::integer;
    END IF;
    IF TG_OP <> 'INSERT' THEN
        visible_delta := visible_delta - (NOT OLD.hidden)::integer;
    END IF;
    IF visible_delta > 0 THEN
        INSERT INTO content.page_engagement AS counts (route, page_id, shard, comments)
        VALUES (home, page_key, bucket, 1)
        ON CONFLICT (route, page_id, shard) DO UPDATE SET comments = counts.comments + 1;
    ELSIF visible_delta < 0 THEN
        UPDATE content.page_engagement SET comments = comments - 1
        WHERE route = home AND page_id = page_key AND shard = bucket;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Missing Page engagement counter';
        END IF;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER blog_comment_engagement AFTER INSERT OR DELETE OR UPDATE OF hidden ON content.blog_comment
    FOR EACH ROW EXECUTE FUNCTION content.adjust_page_engagement();

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
