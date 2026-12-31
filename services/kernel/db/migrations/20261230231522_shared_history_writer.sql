-- migrate:up
-- Record the origin before opening a writer. An installed store with earlier
-- traffic cannot acquire a beginning-of-history certificate by installing code.
LOCK TABLE core.partition, core.receipt, core.outbox, core.history_locator IN SHARE ROW EXCLUSIVE MODE;
ALTER TABLE core.receipt ADD COLUMN history_kind_id bigint, ADD COLUMN history_roles integer;
ALTER TABLE core.outbox ADD COLUMN history_roles integer;

ALTER TABLE core.history_family_definition
    DROP CONSTRAINT history_family_definition_sources_check,
    ADD CONSTRAINT history_family_definition_sources_check CHECK (jsonb_typeof(sources)='array' AND jsonb_array_length(sources) BETWEEN 1 AND 256);

CREATE TABLE core.history_writer_home (
    partition_no integer PRIMARY KEY,
    origin_id uuid DEFAULT gen_random_uuid() NOT NULL,
    node text NOT NULL,
    epoch integer NOT NULL,
    gap text,
    CONSTRAINT history_writer_home_gap_check CHECK (octet_length(gap) BETWEEN 1 AND 160)
);

INSERT INTO core.history_writer_home (partition_no,node,epoch,gap)
SELECT p.partition_no,p.node,p.epoch,
       CASE WHEN p.write_state<>'active' OR p.epoch<>1 OR p.position<>0
             OR EXISTS (SELECT FROM core.receipt r WHERE r.partition_no=p.partition_no)
             OR EXISTS (SELECT FROM core.outbox o WHERE o.partition_no=p.partition_no)
             OR EXISTS (SELECT FROM core.history_locator l WHERE l.partition_no=p.partition_no)
            THEN 'historical-writer-origin-unavailable' END
FROM core.partition p;

-- Only the installed owner composition can use the physical cut. An arbitrary
-- family definition or ad hoc registration still owes explicit owner evidence.
CREATE TABLE core.history_writer_policy (
    singleton boolean PRIMARY KEY CHECK (singleton),
    registry_digest text NOT NULL
);

-- Observations outlive payload deletion. Removing an installed declaration
-- reopens the original obligation even after its last payload is gone.
CREATE TABLE core.history_writer_type (
    producer text NOT NULL,
    kind_id bigint NOT NULL,
    variant text NOT NULL,
    approved boolean DEFAULT false NOT NULL,
    observed boolean DEFAULT false NOT NULL,
    PRIMARY KEY (producer,kind_id,variant),
    CHECK (producer ~ '^[a-z][A-Za-z0-9_.:-]{0,95}$'),
    CHECK (kind_id BETWEEN 0 AND 4294967295),
    CHECK (variant IN ('associated','technical','anonymous-report'))
);
CREATE INDEX history_writer_type_missing ON core.history_writer_type(producer,kind_id,variant)
    WHERE observed AND NOT approved;
CREATE INDEX history_writer_type_installed ON core.history_writer_type(producer,kind_id,variant)
    WHERE approved;

-- All declared producers share these physical writers. A single immutable cut
-- per sealed account/home binds the source and SDK observations to the exact
-- roster and original obligation, without copying a roster for every account.
CREATE TABLE core.history_writer_cut (
    partition_no integer NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    barrier_version integer NOT NULL,
    barrier_at text NOT NULL,
    origin_id uuid NOT NULL,
    partition_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    sdk_cut text NOT NULL,
    registry_digest text NOT NULL,
    domain_generation bigint NOT NULL,
    PRIMARY KEY (partition_no, account_route, account_id),
    CONSTRAINT history_writer_cut_sdk_cut_check CHECK (octet_length(sdk_cut) BETWEEN 1 AND 256)
);

-- The command executor supplies counts from validated scopes, independently
-- of the caller's payload. Reconstruct the physical coordinates after all
-- corresponding inverse roles have been installed in the same transaction.
-- Missing or unsupported declarations permanently charge this writer. A later
-- payload deletion, an empty scan or a new registry cannot remove the charge.
CREATE FUNCTION core.history_writer_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'History writer evidence is permanent' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='history_writer_type' THEN
    IF TG_OP='UPDATE' THEN
      IF (OLD.producer,OLD.kind_id,OLD.variant) IS DISTINCT FROM (NEW.producer,NEW.kind_id,NEW.variant)
         OR (OLD.observed AND NOT NEW.observed) THEN
        RAISE EXCEPTION 'History writer observation cannot be replaced' USING ERRCODE='23514';
      END IF;
      IF (OLD.observed AND NOT OLD.approved)=(NEW.observed AND NOT NEW.approved) THEN RETURN NEW; END IF;
    ELSIF NOT NEW.observed OR NEW.approved THEN RETURN NEW;
    END IF;
  ELSIF TG_TABLE_NAME='history_writer_cut' THEN
    IF (OLD.partition_no,OLD.account_route,OLD.account_id,OLD.barrier_version,OLD.barrier_at,OLD.origin_id)
       IS DISTINCT FROM
       (NEW.partition_no,NEW.account_route,NEW.account_id,NEW.barrier_version,NEW.barrier_at,NEW.origin_id)
       OR OLD.domain_generation>=NEW.domain_generation OR OLD.source_position>NEW.source_position
       OR NOT EXISTS (SELECT FROM core.history_family_domain WHERE singleton AND generation=NEW.domain_generation) THEN
      RAISE EXCEPTION 'History writer cut cannot be replaced' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME='history_writer_home' THEN
    IF (OLD.partition_no,OLD.node,OLD.epoch,OLD.origin_id) IS DISTINCT FROM
       (NEW.partition_no,NEW.node,NEW.epoch,NEW.origin_id) OR NEW.gap IS NULL
       OR (OLD.gap IS NOT NULL AND OLD.gap<>'historical-writer-origin-unavailable') THEN
      RAISE EXCEPTION 'History writer origin cannot be replaced' USING ERRCODE='23514';
    END IF;
  END IF;
  UPDATE core.history_family_domain SET generation=generation+1 WHERE singleton;
  RETURN NEW;
END;
$$;

-- A Global installation is technical only when both originals, the durable
-- marker and every standing grant were written by this exact transaction.
CREATE FUNCTION core.history_fixed_setup(home integer, source_epoch integer, source_position bigint, source_actor uuid, source_transaction uuid, receipt_key text) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE
  global_id CONSTANT uuid := '00000000-0000-8000-8000-000000000000';
  setup_client text := 'content-setup';
  setup_actions text[];
BEGIN
  IF home<>0 OR to_regclass('access.standing_parent_installation') IS NULL THEN RETURN false; END IF;
  CASE source_actor
    WHEN '00000000-0000-8000-8000-000000000001'::uuid THEN
      setup_client:='semantic-setup';
      setup_actions:=ARRAY['statement:propose','subject:create'];
    WHEN '00000000-0000-8000-8000-000000000002'::uuid THEN setup_actions:=ARRAY['reaction:set'];
    WHEN '00000000-0000-8000-8000-000000000003'::uuid THEN setup_actions:=ARRAY['report:create'];
    WHEN '00000000-0000-8000-8000-000000000004'::uuid THEN setup_actions:=ARRAY['thread:create'];
    ELSE RETURN false;
  END CASE;
  RETURN EXISTS (
    SELECT FROM editorial.write_basis b
    JOIN core.receipt r USING(partition_no,transaction_id,epoch,position,principal_kind,principal_id)
    JOIN core.outbox o USING(partition_no,epoch,position)
    JOIN access.standing_parent_installation s ON s.route=0 AND s.resource_id=global_id
      AND s.actions=setup_actions AND s.transaction_id=b.transaction_id
    WHERE b.partition_no=0 AND b.position=source_position AND b.epoch=source_epoch
      AND b.transaction_id=source_transaction AND b.principal_kind='account' AND b.principal_id=source_actor
      AND b.client_id=setup_client AND b.requested_by IS NULL
      AND NOT EXISTS (SELECT FROM access.account a WHERE a.route=0 AND a.account_id=source_actor)
      AND r.command_kind='access.standing-parent.setup' AND r.history_kind_id=6249 AND r.history_roles=0
      AND r.idempotency_key ~ '^rk1[.](0|[1-9][0-9]{0,2})[.][a-zA-Z0-9_-]{43}$'
      AND (receipt_key IS NULL OR r.idempotency_key=receipt_key)
      AND r.payload_state='present' AND r.response=jsonb_build_object('resource',
        jsonb_build_object('route',0,'id',global_id),'actions',setup_actions)
      AND o.event_seq=0 AND o.event_count=1 AND o.type='com.rezics.access.standing-parent.installed.v1'
      AND o.history_roles=0 AND o.subject=global_id::text AND o.payload_state='present' AND o.data=r.response
      AND b.xmin=pg_current_xact_id()::xid AND b.xmin=r.xmin AND b.xmin=o.xmin AND b.xmin=s.xmin
      AND NOT EXISTS (
        -- At most two point seeks. The unbounded upper interval, if present,
        -- is last in the grant's nonoverlapping validity order.
        SELECT FROM unnest(setup_actions) AS required(action)
        WHERE NOT EXISTS (
          SELECT FROM (
            SELECT g.transaction_id,g.valid,g.xmin AS written
            FROM access.resource_grant g
            WHERE g.route=0 AND g.resource_id=global_id AND g.subject_kind='active_accounts'
              AND g.subject_id='00000000-0000-0000-0000-000000000000'::uuid
              AND g.subject_role='' AND g.action=required.action
            ORDER BY g.valid DESC LIMIT 1
          ) newest
          WHERE newest.transaction_id=source_transaction AND newest.written=b.xmin
            AND upper_inf(newest.valid) AND lower_inc(newest.valid) AND NOT lower_inf(newest.valid)
        )
      )
  );
END;
$$;

-- Both halves verify the same anonymous, non-account report transaction.
CREATE FUNCTION core.history_anonymous_report(home integer, source_epoch integer, source_position bigint) RETURNS boolean
    LANGUAGE sql
    AS $$
  SELECT EXISTS (
    SELECT FROM editorial.write_basis b
    JOIN core.receipt r USING(partition_no,transaction_id,epoch,position)
    JOIN core.outbox o USING(partition_no,epoch,position)
    WHERE b.partition_no=home AND b.position=source_position AND b.epoch=source_epoch
      AND b.principal_kind='anonymous' AND b.client_id IS NULL AND b.requested_by IS NULL
      AND r.principal_kind=b.principal_kind AND r.principal_id=b.principal_id
      AND r.command_kind='content.report.create' AND r.history_kind_id=2108 AND r.history_roles=0
      AND r.response=jsonb_build_object('reportId',o.subject)
      AND o.event_seq=0 AND o.event_count=1 AND o.type='com.rezics.content.report.created.v1'
      AND o.history_roles=0 AND o.subject=o.data->>'reportId'
      AND o.data->>'targetKind' IN ('board','thread','post','realm','subject','manuscript')
      AND o.data-ARRAY['reportId','targetId','targetKind','revisionId']='{}'::jsonb
      AND b.xmin=pg_current_xact_id()::xid AND b.xmin=r.xmin AND b.xmin=o.xmin
  );
$$;

CREATE FUNCTION core.history_require_writer() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source bytea; kind text; writer text; actual integer; variant_name text;
  numeric_kind bigint:=0; attribution record; bound boolean;
BEGIN
  IF TG_TABLE_NAME='outbox' THEN
    kind:='outbox-event/v1';
    writer:=NEW.type;
    IF NEW.history_roles=0 THEN
      SELECT principal_kind,principal_id,client_id,requested_by,transaction_id INTO attribution
        FROM editorial.write_basis WHERE partition_no=NEW.partition_no AND position=NEW.position;
      IF writer='com.rezics.access.standing-parent.installed.v1' THEN
        IF FOUND AND NEW.event_seq=0 AND NEW.event_count=1 AND core.history_fixed_setup(
          NEW.partition_no,NEW.epoch,NEW.position,attribution.principal_id,attribution.transaction_id,NULL
        ) THEN variant_name:='technical'; END IF;
      ELSIF NOT FOUND THEN
        -- The subject here is the originating event UUID. Bind it to the
        -- native cursor mutation, even on a gate completed during admission.
        IF writer IN ('com.rezics.content.review-discovery.opened.v1',
                      'com.rezics.content.review-discovery.progress.v1') THEN
          IF to_regclass('content.review_discovery_work') IS NOT NULL
             AND NEW.subject=NEW.data->>'id' AND NEW.subject ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' THEN
            EXECUTE $review$
              SELECT EXISTS (SELECT FROM content.review_discovery_work w
                WHERE w.route=$1*16 AND w.id=$2::uuid AND w.origin->>'id'=$2
                  AND w.origin->>'partition'=$1::text AND w.xmin=pg_current_xact_id()::xid
                  AND CASE WHEN $4 THEN w.version=1 AND NOT w.complete
                            AND $3=jsonb_build_object('route',w.route,'id',w.id)
                      ELSE w.version>1 AND $3=jsonb_build_object('route',w.route,'id',w.id,
                           'version',w.version::text,'complete',w.complete) END)
            $review$ INTO bound USING NEW.partition_no,NEW.subject,NEW.data,
              writer='com.rezics.content.review-discovery.opened.v1';
            IF bound THEN variant_name:='technical'; END IF;
          END IF;
        ELSIF writer='com.rezics.content.review-discovery.changed.v1' THEN
          IF to_regclass('content.review_discovery_change') IS NOT NULL AND NEW.subject IS NULL
             AND jsonb_typeof(NEW.data->'ids')='array' THEN
            -- Match at most one 100-thread page at the exact committed frontier.
            EXECUTE $review$
              SELECT EXISTS (SELECT FROM content.review_discovery_frontier f
                WHERE f.route=$1*16 AND f.xmin=pg_current_xact_id()::xid
                  AND jsonb_array_length($2->'ids') BETWEEN 1 AND 100
                  AND $2=jsonb_build_object('partition',$1,'through',f.position::text,'origin',$2->'origin',
                    'ids',(SELECT jsonb_agg(c.thread_id ORDER BY c.position)
                           FROM content.review_discovery_change c WHERE c.partition_no=$1
                             AND c.position BETWEEN f.position-LEAST(100,jsonb_array_length($2->'ids'))+1 AND f.position
                             AND c.origin=$2->'origin' AND c.xmin=pg_current_xact_id()::xid)))
            $review$ INTO bound USING NEW.partition_no,NEW.data;
            IF bound THEN variant_name:='technical'; END IF;
          END IF;
        ELSIF writer='com.rezics.content.report.resolved.v1' THEN
          -- Automatic resolutions without a personal decision have an exact
          -- native source. A human resolver requires an associated event.
          IF to_regclass('content.report') IS NOT NULL
             AND NEW.subject ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
             AND NEW.data=jsonb_build_object('reportId',NEW.subject) THEN
            EXECUTE $resolution$
              SELECT EXISTS (SELECT FROM content.report r
                WHERE r.route=get_byte(uuid_send($2::uuid),10)*256+get_byte(uuid_send($2::uuid),11)
                  AND r.route/16=$1 AND r.report_id=$2::uuid AND r.xmin=pg_current_xact_id()::xid
                  AND r.outcome='actioned' AND r.resolved_by IS NULL AND NOT r.resolver_erased)
            $resolution$ INTO bound USING NEW.partition_no,NEW.subject;
            IF bound THEN variant_name:='technical'; END IF;
          END IF;
        ELSIF (CASE
          WHEN writer IN ('com.rezics.rating.public_figure.changed.v1','com.rezics.rating.realm_rank.changed.v1',
                          'com.rezics.library.subject.listed.v1') THEN NEW.subject=NEW.data->>'subjectId'
          WHEN writer='com.rezics.content.post.erased.v1' THEN
            NEW.subject=NEW.data->>'postId' AND NEW.data->'accountErasure'='true'::jsonb
          WHEN writer='com.rezics.content.moderation.erasure.v1' THEN
            NEW.subject IS NULL AND NEW.data->'postIds'='[]'::jsonb AND NEW.data->'mediaIds'='[]'::jsonb
          WHEN writer='com.rezics.content.report-target.projected.v1' THEN
            NEW.subject=NEW.data->>'targetId' AND NEW.data->>'targetKind' IN ('board','thread','post','realm','subject','manuscript')
          WHEN writer IN ('com.rezics.content.media.collection-pending.v1','com.rezics.content.media.collected.v1',
                          'com.rezics.content.media.purged.v1') THEN NEW.subject=NEW.data->>'mediaId' AND NEW.data ? 'containerId'
          ELSE NEW.subject IS NULL END) THEN variant_name:='technical';
        END IF;
      ELSIF attribution.principal_kind='anonymous' AND writer='com.rezics.content.report.created.v1'
         AND core.history_anonymous_report(NEW.partition_no,NEW.epoch,NEW.position) THEN
        variant_name:='anonymous-report';
      ELSIF attribution.principal_kind='account' AND attribution.requested_by IS NULL AND NEW.subject IS NULL THEN
        IF attribution.principal_id='00000000-0000-8000-8000-000000000001'
          AND ((attribution.client_id='internal-semantic-context-directory'
             AND writer='com.rezics.semantic.context-directory.changed.v1' AND NEW.data='{}'::jsonb)
           OR (attribution.client_id IN ('internal-semantic-erasure','internal-semantic-erasure-source')
             AND writer IN ('com.rezics.semantic.erasure.checkpoint.v1','com.rezics.semantic.erasure.scheduled.v1'))
           OR (attribution.client_id='internal-semantic-erasure'
             AND writer IN ('com.rezics.semantic.canonical-generation.committed.v1',
                            'com.rezics.semantic.identity-epoch.bootstrap-scheduled.v1')
             AND NEW.data->>'partition'=NEW.partition_no::text)) THEN
          variant_name:='technical';
        ELSIF attribution.client_id='semantic-account-agent' AND NEW.event_count=1
          AND writer='com.rezics.semantic.erasure.checkpoint.v1' AND NEW.data='{}'::jsonb
          AND to_regclass('semantic.erasure_source_commit') IS NOT NULL THEN
          -- This Main-only source independently verifies the terminal role,
          -- original write basis and absence of any command receipt.
          EXECUTE 'SELECT EXISTS (SELECT FROM semantic.erasure_source_commit
             WHERE partition_no=$1 AND transaction_id=$2 AND epoch=$3 AND position=$4 AND agent_event
               AND xmin=pg_current_xact_id()::xid)'
            INTO bound USING NEW.partition_no,attribution.transaction_id,NEW.epoch,NEW.position;
          IF bound THEN variant_name:='technical'; END IF;
        END IF;
      END IF;
    ELSIF NEW.history_roles BETWEEN 1 AND 64 AND NEW.event_seq BETWEEN 0 AND 999 THEN
      source:=decode('0102','hex') || int2send(NEW.partition_no::smallint) || int8send(NEW.position)
              || int2send(NEW.event_seq::smallint);
    END IF;
  ELSE
    kind:='command-receipt/v1';
    writer:=NEW.command_kind;
    numeric_kind:=NEW.history_kind_id;
    IF NEW.history_roles=0 AND NEW.principal_kind='account' AND writer='access.standing-parent.setup'
       AND numeric_kind=6249 AND core.history_fixed_setup(
         NEW.partition_no,NEW.epoch,NEW.position,NEW.principal_id,NEW.transaction_id,NEW.idempotency_key
       ) THEN
      variant_name:='technical';
    ELSIF NEW.history_roles=0 AND NEW.principal_kind='anonymous' AND writer='content.report.create'
       AND numeric_kind=2108 AND core.history_anonymous_report(NEW.partition_no,NEW.epoch,NEW.position) THEN
      variant_name:='anonymous-report';
    ELSIF NEW.history_roles BETWEEN 1 AND 64 AND NEW.history_kind_id BETWEEN 1 AND 4294967295
       AND NEW.idempotency_key ~ '^rk1[.](0|[1-9][0-9]{0,2})[.][a-zA-Z0-9_-]{43}$' THEN
      source:=decode('0101','hex') || int2send(NEW.partition_no::smallint)
       || CASE WHEN NEW.principal_kind='account' THEN decode('01','hex') ELSE decode('00','hex') END
       || uuid_send(NEW.principal_id) || substring(int8send(NEW.history_kind_id) from 5 for 4)
       || int2send(split_part(NEW.idempotency_key,'.',2)::smallint)
       || decode(translate(split_part(NEW.idempotency_key,'.',3),'-_','+/') || '=', 'base64');
    END IF;
  END IF;
  IF source IS NOT NULL THEN
    SELECT count(*) INTO actual FROM (
      SELECT FROM core.history_locator l
        WHERE l.partition_no=NEW.partition_no AND l.artifact_type=kind AND l.locator=source
          AND l.minimizer_version=1 AND l.roles>0 AND l.xmin=pg_current_xact_id()::xid LIMIT 65
    ) AS roles;
    IF actual=NEW.history_roles THEN variant_name:='associated'; END IF;
  END IF;
  IF variant_name IS NOT NULL AND writer ~ '^[a-z][a-zA-Z0-9_.:-]{0,95}$' THEN
    IF NOT EXISTS (SELECT FROM core.history_writer_type WHERE producer=writer AND kind_id=numeric_kind
                    AND variant=variant_name AND observed) THEN
      INSERT INTO core.history_writer_type AS t(producer,kind_id,variant,observed)
        VALUES(writer,numeric_kind,variant_name,true)
        ON CONFLICT(producer,kind_id,variant) DO UPDATE SET observed=true WHERE NOT t.observed;
    END IF;
    RETURN NULL;
  END IF;
  UPDATE core.history_writer_home SET gap=kind||':'||
    CASE WHEN writer ~ '^[a-z][a-zA-Z0-9_.:-]{0,95}$' THEN writer ELSE 'unknown' END||':source-unverified'
  WHERE partition_no=NEW.partition_no AND (gap IS NULL OR gap='historical-writer-origin-unavailable');
  RETURN NULL;
END;
$$;

-- The first seal and its monotone completion cannot revoke a certificate:
-- that certificate could only exist after the same prefix had been sealed.
-- Resetting every other family on each first seal makes independent scans
-- continually replay the prefix. Loss or replacement still revokes all proof.
CREATE FUNCTION core.history_seal_invalidated() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
  ELSIF (NEW.partition_no,NEW.account_route,NEW.account_id) IS DISTINCT FROM
        (OLD.partition_no,OLD.account_route,OLD.account_id) THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
    PERFORM core.history_family_touch(NEW.account_route,NEW.account_id);
  ELSIF OLD.phase<>'open' AND
      (OLD.barrier_id IS DISTINCT FROM NEW.barrier_id OR NEW.phase='open'
        OR (OLD.phase='complete' AND NEW.phase<>'complete')) THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER history_family_seal_changed AFTER DELETE OR UPDATE ON core.history_seal
    FOR EACH ROW EXECUTE FUNCTION core.history_seal_invalidated();

CREATE TRIGGER history_writer_cut_changed BEFORE DELETE OR UPDATE ON core.history_writer_cut
    FOR EACH ROW EXECUTE FUNCTION core.history_writer_changed();
CREATE TRIGGER history_writer_home_changed BEFORE DELETE OR UPDATE ON core.history_writer_home
    FOR EACH ROW EXECUTE FUNCTION core.history_writer_changed();
CREATE TRIGGER history_writer_policy_changed BEFORE DELETE OR UPDATE ON core.history_writer_policy
    FOR EACH ROW EXECUTE FUNCTION core.history_writer_changed();
CREATE TRIGGER history_writer_type_changed AFTER INSERT OR UPDATE OR DELETE ON core.history_writer_type
    FOR EACH ROW EXECUTE FUNCTION core.history_writer_changed();

CREATE CONSTRAINT TRIGGER history_outbox_writer AFTER INSERT ON core.outbox
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.history_require_writer();
ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER history_outbox_writer;
CREATE CONSTRAINT TRIGGER history_receipt_writer AFTER INSERT ON core.receipt
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.history_require_writer();
ALTER TABLE core.receipt ENABLE ALWAYS TRIGGER history_receipt_writer;

UPDATE core.history_family_domain SET generation=generation+1 WHERE singleton;

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Preserve History writer cuts and restore the previous compatible runtime';
END $$;
