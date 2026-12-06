-- migrate:up

-- Delete the single review destination seeded by the superseded schema during a fresh install.
DELETE FROM content.board
WHERE route = 0 AND board_id = '00000000-0000-8000-8000-000000000001'
  AND realm_id IS NULL AND subject_id IS NOT NULL;

ALTER TABLE content.board RENAME TO publication_policy;
ALTER TABLE content.board_thread RENAME TO publication_policy_thread;
ALTER TABLE content.board_slow_actor RENAME TO publication_slow_actor;
ALTER TABLE content.board_slow_mode RENAME TO publication_slow_mode;
ALTER TABLE content.board_slow_permit RENAME TO publication_slow_permit;
ALTER TABLE content.board_slow_ticket RENAME TO publication_slow_ticket;
ALTER TABLE content.board_watch RENAME TO publication_watch;
ALTER TABLE content.board_watch_notice_work RENAME TO publication_watch_notice_work;
ALTER TABLE content.board_report_candidate RENAME TO publication_report_candidate;

ALTER TABLE content.publication_policy
  DROP COLUMN subject_id,
  ADD CONSTRAINT publication_policy_global_route CHECK (realm_id IS NOT NULL OR route = 0),
  ADD CONSTRAINT publication_policy_active CHECK (visibility = 'published');

ALTER TABLE content.publication_policy
  ADD CONSTRAINT publication_policy_place_purpose UNIQUE NULLS NOT DISTINCT (route, realm_id, purpose);

CREATE OR REPLACE FUNCTION content.record_review_discovery_dependencies() RETURNS trigger
LANGUAGE plpgsql AS $$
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
      ('realm',place.realm_id),('space',r.space_id),('context',r.context_id),
      ('context','00000000-0000-8000-8000-000000000000'::uuid)) AS keys(kind,id)
    WHERE keys.id IS NOT NULL
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;


ALTER TABLE content.notice DROP CONSTRAINT notice_kind_check;
ALTER TABLE content.notice ADD CONSTRAINT notice_kind_check
  CHECK (kind IN ('reply', 'mention', 'thread_watch', 'publication_activity', 'geo_subscription', 'moderation_decision'));
ALTER TABLE content.notice_finalization DROP CONSTRAINT notice_finalization_kind_check;
ALTER TABLE content.notice_finalization ADD CONSTRAINT notice_finalization_kind_check
  CHECK (kind IN ('reply', 'mention', 'thread_watch', 'publication_activity', 'geo_subscription'));

-- migrate:down

ALTER TABLE content.notice DROP CONSTRAINT notice_kind_check;
ALTER TABLE content.notice ADD CONSTRAINT notice_kind_check
  CHECK (kind IN ('reply', 'mention', 'thread_watch', 'board_activity', 'geo_subscription', 'moderation_decision'));
ALTER TABLE content.notice_finalization DROP CONSTRAINT notice_finalization_kind_check;
ALTER TABLE content.notice_finalization ADD CONSTRAINT notice_finalization_kind_check
  CHECK (kind IN ('reply', 'mention', 'thread_watch', 'board_activity', 'geo_subscription'));

-- Publication policies belong to Global or a Realm and have one current schema.
