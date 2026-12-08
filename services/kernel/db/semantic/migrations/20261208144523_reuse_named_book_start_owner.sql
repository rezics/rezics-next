-- migrate:up
CREATE OR REPLACE FUNCTION semantic.start_named_discovery_book_page(jsonb, bigint, text, text[], integer, integer, uuid, uuid, integer, text) RETURNS TABLE(proof jsonb)
    LANGUAGE plpgsql
    AS $_$
DECLARE
  member jsonb;
  v_page uuid;
  planned uuid;
BEGIN
  IF $8 IS NOT NULL THEN
    member := $1->0;
    v_page := (member->>'page_id')::uuid;
    IF current_setting('transaction_isolation') <> 'read committed'
       OR $5 IS DISTINCT FROM 1 OR jsonb_array_length($1) IS DISTINCT FROM 1
       OR v_page IS NULL OR v_page IS DISTINCT FROM (member->>'start_id')::uuid
       OR $9 IS NULL OR $10 IS NULL THEN
      RETURN;
    END IF;
    WITH locked AS MATERIALIZED (
      SELECT o.partition_no, o.observation, o.registration, r.definition, r.consumer
      FROM search.public_filter_observation o
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
      JOIN search.public_filter_reference f ON (f.partition_no,f.observation,f.token)=(o.partition_no,o.observation,$8)
      WHERE (o.partition_no,o.observation)=(0,member->>'observation')
        AND o.state='open' AND o.expires_at>$2 AND f.expires_at>$2 AND r.state='active'
        AND NOT EXISTS (
          SELECT 1 FROM search.public_filter_coverage_page p
          WHERE (p.partition_no,p.observation)=(o.partition_no,o.observation)
            AND (p.state IN ('planned','open','sealed') OR p.pending IS NOT NULL)
        )
      FOR UPDATE OF o FOR SHARE OF r,f
    )
    INSERT INTO search.public_filter_coverage_page
      (partition_no,id,observation,registration,definition,consumer,deadline,reference_token,
       boundary,boundary_consumed,boundary_window,ceiling,state,work)
    SELECT partition_no,v_page,observation,registration,definition,consumer,(member->>'deadline')::bigint,$8,
      NULL,0,NULL,$9,'planned',$10 FROM locked
    RETURNING id INTO planned;
    IF planned IS DISTINCT FROM v_page THEN RETURN; END IF;
  END IF;

  RETURN QUERY
  WITH width AS (SELECT $5::integer AS plans,$1::jsonb AS members), input AS MATERIALIZED (
    SELECT m.*,$2::bigint AS now,$3::text AS route_digest,$4::text[] AS catalogue_text_keys
    -- Composed Book pages have their own statement. This role binds exactly one observation.
    FROM width w CROSS JOIN LATERAL jsonb_to_record(w.members->0) m(slot integer,observation text,queried text,consumer text,
      physical_target text,incarnation text,execution_id text,start_id uuid,deadline bigint,page_id uuid,
      publication_job uuid,publication_bootstrap uuid,terminal_step uuid,terminal_root text)
    WHERE w.plans=1 AND jsonb_array_length(w.members)=1
  ),
  binding AS MATERIALIZED (
    SELECT i.slot,i.execution_id,i.start_id AS requested_start,i.deadline,o.partition_no,o.observation,o.registration,o.queried,o.covered,
      attached.consumer,attached.registered_definition AS definition,i.physical_target,attached.generation AS coverage_generation,
      i.incarnation,b.bootstrap,b.book_withdrawals,b.read_definition,b.consumer AS bootstrap_consumer,
      b.snapshot_kind,b.coverage_generation AS covered_generation,attached.coverage_root,
      attached.bootstrap AS coverage_bootstrap,attached.registration AS coverage_registration,

      pending_scope.keys AS pending_keys,
      false AS withdrawal_verified,false AS pending_verified,NULL::integer AS tag_change_keys,
      attached.source_id,attached.configuration,attached.owner_epoch,attached.route_digest,
      attached.release_digest,attached.capture,b.book_request_capture,attached.dependency_keys,attached.coverage_keys,
      -- Paged FINAL validates the tail as part of the ordered page_children.
      CASE WHEN pg.id IS NULL THEN e.execution END AS execution,
      CASE WHEN pg.id IS NULL THEN e.consumer_window END AS consumer_window,
      st.id AS start_id,st.start_generation,st.deadline AS start_deadline,
      pg.id AS page_id,pg.state AS page_state,pg.rounds AS page_rounds,pg.boundary,pg.boundary_consumed,pg.boundary_window,
      pg.charged AS page_charged,pg.ceiling AS page_ceiling,pg.tail AS page_tail,pg.tail_consumed
    -- Each observation names one row at every hop. Resolve those primary keys before evaluating
    -- the independent publication, lease and window witnesses on a fresh backend.
    FROM input i
    JOIN LATERAL (
      SELECT o.* FROM search.public_filter_observation o
      WHERE (o.partition_no,o.observation)=(0,i.observation) LIMIT 1
    ) o ON true
    JOIN LATERAL (
      SELECT b.* FROM semantic.public_filter_bootstrap b
      WHERE b.partition_no=0 AND b.bootstrap=
        CASE WHEN o.consumer_bootstrap ~ '^0:[0-9a-f-]{36}$' THEN substr(o.consumer_bootstrap,3)::uuid END LIMIT 1
    ) b ON true
    -- The original binding proves the same registration, target, Definition,
    -- Source and active owner in this START snapshot.
    JOIN LATERAL semantic.discovery_book_original_binding(
      i.physical_target,i.incarnation,o.registration,b.read_definition,b.coverage_publication
    ) attached ON b.book_request_capture IS NOT NULL
    CROSS JOIN LATERAL (
      SELECT attached.coverage_keys
        || CASE WHEN '["scope","catalogue-text"]'=ANY(attached.coverage_keys)
           THEN i.catalogue_text_keys ELSE '{}'::text[] END AS keys
    ) pending_scope

    LEFT JOIN LATERAL (
      SELECT e.* FROM search.public_filter_execution e
      WHERE (e.partition_no,e.observation,e.id)=(o.partition_no,o.observation,i.execution_id) LIMIT 1
    ) e ON true
    LEFT JOIN LATERAL (
      SELECT st.* FROM semantic.public_filter_population_start st
      WHERE st.partition_no=o.partition_no AND st.id=i.start_id LIMIT 1
    ) st ON true
    LEFT JOIN LATERAL (
      SELECT pg.* FROM search.public_filter_coverage_page pg
      WHERE (pg.partition_no,pg.id)=(o.partition_no,coalesce(i.page_id,e.page_id)) LIMIT 1
    ) pg ON true
    LEFT JOIN LATERAL (
      SELECT f.* FROM search.public_filter_reference f
      WHERE (f.partition_no,f.observation,f.token)=(pg.partition_no,pg.observation,pg.reference_token) AND f.expires_at>i.now LIMIT 1
    ) f ON true
    WHERE ((SELECT plans FROM width)=1 OR (pg.id IS NOT NULL AND pg.deadline=i.deadline AND pg.deadline>i.now
        AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL
        AND semantic.public_filter_native_json(attached.capture::jsonb)->'bookTypeList'='true'::jsonb))
      AND o.state='open' AND o.expires_at>i.now AND o.queried=i.queried
      AND attached.consumer=i.consumer
      AND b.coverage_publication IS NOT NULL AND b.book_withdrawals IS NULL AND b.bootstrap=$7::uuid AND b.snapshot_kind='pit' AND b.state='adopted' AND b.queried=o.observation AND b.owner_epoch=attached.owner_epoch AND b.coverage_generation IS NOT NULL
      AND b.book_request_capture IS NOT NULL AND o.observation='0:'||b.bootstrap::text
      AND attached.job=b.coverage_publication AND attached.generation>=b.coverage_generation
      AND b.coverage_generation>=attached.covered_generation
      AND CASE WHEN EXISTS (SELECT FROM core.subject_subscription_v1 WHERE bootstrap=attached.bootstrap)
        THEN EXISTS (SELECT FROM search.public_filter_original_home(o.partition_no,attached.registration,attached.bootstrap,4095)
          WHERE root=attached.coverage_root)
        ELSE true END
      AND attached.route_digest=i.route_digest AND attached.coverage_keys IS NOT NULL
      AND (EXISTS (SELECT 1 FROM semantic.definition_release WHERE route=0 AND digest=attached.release_digest)
        OR EXISTS (SELECT 1 FROM semantic.release_composite WHERE digest=attached.release_digest))
      AND (
        (i.publication_job IS NULL AND (i.execution_id IS NULL OR
          (e.id IS NOT NULL AND st.id IS NOT NULL
           AND (st.registration,st.observation,st.bootstrap,st.read_definition,st.consumer,
                st.covered_generation,st.owner_epoch)=
               (o.registration,o.observation,b.bootstrap,b.read_definition,attached.consumer,b.coverage_generation,attached.owner_epoch))))
        OR EXISTS (
          SELECT 1 FROM semantic.public_filter_repair_step seal
          WHERE (seal.partition_no,seal.bootstrap,seal.execution,seal.step)=(0,b.bootstrap,e.id,i.terminal_step)
          AND i.publication_job=b.publication_job AND i.publication_bootstrap=b.bootstrap
            AND b.publication_observation=o.observation AND b.publication_execution=e.id
            AND b.snapshot_kind='prepared' AND e.page_id IS NULL AND e.consumer_window IS NULL
            AND seal.complete AND seal.verified_root=i.terminal_root AND seal.verified_next IS NULL AND seal.ack_after=4096
        )
      )
      AND ((pg.id IS NULL AND i.page_id IS NULL AND e.page_id IS NULL)
        OR ((pg.observation,pg.registration,pg.definition,pg.consumer)=
          (o.observation,o.registration,attached.registered_definition,attached.consumer)
          AND f.token IS NOT NULL
          AND ((i.execution_id IS NULL AND pg.id=i.start_id
            AND pg.state='planned' AND pg.deadline=i.deadline AND pg.rounds=0 AND pg.pending IS NULL)
          OR (i.execution_id IS NOT NULL AND pg.id=st.id AND pg.state IN ('sealed','finished')
            AND pg.pending IS NULL AND pg.tail=e.id AND pg.tail_consumed IS NOT NULL AND pg.rounds BETWEEN 1 AND 3))))
  ), scopes AS MATERIALIZED (
    -- Compare the controls resolved from every immutable child. In particular, a
    -- newer covered cut or a different withdrawal proof cannot stand in for an older one.
    SELECT DISTINCT partition_no,coverage_registration,coverage_bootstrap,coverage_root,coverage_generation,owner_epoch,
      covered_generation,start_generation,book_withdrawals,pending_keys,withdrawal_verified,pending_verified,
      least(covered_generation,coalesce(start_generation,covered_generation)) AS since
    FROM binding
  ), population AS MATERIALIZED (
    SELECT scope.* FROM scopes scope WHERE (SELECT count(*) FROM scopes)=1
      AND (SELECT count(*) FROM binding)=(SELECT plans FROM width)
      -- Book PIT plans retain min(600,6*slots+3), whose integer quotient by six is slots.
      AND ((SELECT plans FROM width)=1 OR (SELECT sum(page_ceiling/6) FROM binding)<=$6::integer)
      -- A withdrawn ID can be completely absent from the PIT. Its original home
      -- still participates in the independent start and final owner checks.
      /* semantic.book-withdrawals */
      AND CASE WHEN scope.withdrawal_verified THEN true ELSE NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(scope.book_withdrawals) w(home integer,epoch integer,route integer,id uuid,visibility text,revision text)
        LEFT JOIN core.partition owner ON owner.partition_no=w.home
        LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=w.home
        LEFT JOIN semantic.subject s ON (s.route,s.subject_id)=(w.route,w.id)
        WHERE owner.write_state IS DISTINCT FROM 'active' OR owner.epoch IS DISTINCT FROM w.epoch
          OR n.owner_epoch IS DISTINCT FROM w.epoch OR n.population_fenced IS DISTINCT FROM false
          OR s.visibility IS DISTINCT FROM w.visibility OR s.security_revision::text IS DISTINCT FROM w.revision
      ) END
      /* semantic.end-book-withdrawals */
  ), pending AS MATERIALIZED (
    -- The exact complete compiler closure is persisted by the original definition
    -- writer. LIMIT precedes every receiver-summary or own-row lookup.
    SELECT 1 FROM population scope
    WHERE CASE WHEN scope.pending_verified THEN false ELSE EXISTS (
      SELECT 1 FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(scope.pending_keys)
    ) END
  ), fenced AS MATERIALIZED (
    SELECT 1 WHERE CASE
      WHEN EXISTS(SELECT 1 FROM pending) OR EXISTS(SELECT 1 FROM population WHERE withdrawal_verified) THEN false
      ELSE EXISTS(SELECT 1 FROM semantic.public_filter_privacy_head WHERE population_fenced)
    END
  ), behind AS MATERIALIZED (
    SELECT h.source_home,h.source_epoch FROM (SELECT * FROM population WHERE NOT withdrawal_verified) b
    CROSS JOIN LATERAL (
      SELECT source_home,source_epoch FROM semantic.public_filter_effective_homes(
        b.coverage_registration,b.coverage_bootstrap,NULL,CASE WHEN b.book_withdrawals IS NULL THEN 1 ELSE 9 END) h
      WHERE semantic.public_filter_book_withdrawal_covers(h,b.coverage_bootstrap,b.book_withdrawals) IS NOT TRUE
      ORDER BY source_home LIMIT 1
    ) h WHERE NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
  ), changed AS MATERIALIZED (
    SELECT h.source_home,h.source_epoch FROM population b
    CROSS JOIN LATERAL (
      SELECT source_home,source_epoch FROM search.public_filter_first_change_v1(b.coverage_registration,b.since) h
    ) h WHERE NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
      AND NOT EXISTS(SELECT 1 FROM behind)
  ), heads AS MATERIALIZED (
    SELECT 'pending'::text AS phase,h.source_home,h.source_epoch,
      n.owner_epoch AS current_epoch,n.position::text,n.population_fenced
    FROM behind h LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=h.source_home
    UNION ALL
    SELECT 'changed',h.source_home,h.source_epoch,n.owner_epoch,n.position::text,n.population_fenced
    FROM changed h LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=h.source_home
  )
  , checked AS MATERIALIZED (
         SELECT b.*,NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
           AND NOT EXISTS(SELECT 1 FROM heads) AS admitted,'[]'::jsonb AS page_children,
           0 AS own_homes,false AS own_book_baseline_lookup,false AS own_book_baseline_used,
      false AS own_book_head_lookup,0 AS own_book_heads_reused,0 AS own_subjects,0 AS own_births
         FROM binding b WHERE b.execution_id IS NULL AND EXISTS(SELECT 1 FROM population)
       )
  , inserted AS (
    INSERT INTO semantic.public_filter_population_start
      (partition_no,id,registration,observation,bootstrap,read_definition,consumer,
       covered_generation,start_generation,owner_epoch,deadline)
    SELECT partition_no,requested_start,registration,observation,bootstrap,read_definition,consumer,
      covered_generation,coverage_generation,owner_epoch,deadline FROM checked WHERE admitted AND execution_id IS NULL
    RETURNING id
  ), started_page AS (
    UPDATE search.public_filter_coverage_page pg SET state='open',revision=revision+1
    FROM inserted i WHERE (pg.partition_no,pg.id)=(0,i.id) AND pg.state='planned'
    RETURNING pg.id
  ), finished_page AS (
    UPDATE search.public_filter_coverage_page pg SET state='finished',revision=revision+1
    FROM checked b WHERE (pg.partition_no,pg.id)=(b.partition_no,b.page_id)
      AND b.admitted AND b.execution_id IS NOT NULL AND pg.state='sealed'
    RETURNING pg.id
  )
  , receipt AS (
  SELECT b.*,EXISTS(SELECT 1 FROM pending) AS pending,EXISTS(SELECT 1 FROM fenced) AS fenced,
    i.id::text AS inserted_start,s.id::text AS started_page,f.id::text AS finished_page,
    coalesce((SELECT jsonb_agg(to_jsonb(h)) FROM heads h),'[]'::jsonb) AS heads
  FROM checked b LEFT JOIN inserted i ON i.id=b.requested_start
  LEFT JOIN started_page s ON s.id=b.page_id LEFT JOIN finished_page f ON f.id=b.page_id
  ORDER BY b.slot
  )
  SELECT to_jsonb(r) || jsonb_build_object(
    'deadline',r.deadline::text,
    'coverage_generation',r.coverage_generation::text,
    'covered_generation',r.covered_generation::text,
    'start_generation',r.start_generation::text,
    'start_deadline',r.start_deadline::text
  ) FROM receipt r;
END;
$_$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.start_named_discovery_book_page(jsonb, bigint, text, text[], integer, integer, uuid, uuid, integer, text) RETURNS TABLE(proof jsonb)
    LANGUAGE plpgsql
    AS $_$
DECLARE
  member jsonb;
  v_page uuid;
  planned uuid;
BEGIN
  IF $8 IS NOT NULL THEN
    member := $1->0;
    v_page := (member->>'page_id')::uuid;
    IF current_setting('transaction_isolation') <> 'read committed'
       OR $5 IS DISTINCT FROM 1 OR jsonb_array_length($1) IS DISTINCT FROM 1
       OR v_page IS NULL OR v_page IS DISTINCT FROM (member->>'start_id')::uuid
       OR $9 IS NULL OR $10 IS NULL THEN
      RETURN;
    END IF;
    WITH locked AS MATERIALIZED (
      SELECT o.partition_no, o.observation, o.registration, r.definition, r.consumer
      FROM search.public_filter_observation o
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
      JOIN search.public_filter_reference f ON (f.partition_no,f.observation,f.token)=(o.partition_no,o.observation,$8)
      WHERE (o.partition_no,o.observation)=(0,member->>'observation')
        AND o.state='open' AND o.expires_at>$2 AND f.expires_at>$2 AND r.state='active'
        AND NOT EXISTS (
          SELECT 1 FROM search.public_filter_coverage_page p
          WHERE (p.partition_no,p.observation)=(o.partition_no,o.observation)
            AND (p.state IN ('planned','open','sealed') OR p.pending IS NOT NULL)
        )
      FOR UPDATE OF o FOR SHARE OF r,f
    )
    INSERT INTO search.public_filter_coverage_page
      (partition_no,id,observation,registration,definition,consumer,deadline,reference_token,
       boundary,boundary_consumed,boundary_window,ceiling,state,work)
    SELECT partition_no,v_page,observation,registration,definition,consumer,(member->>'deadline')::bigint,$8,
      NULL,0,NULL,$9,'planned',$10 FROM locked
    RETURNING id INTO planned;
    IF planned IS DISTINCT FROM v_page THEN RETURN; END IF;
  END IF;

  RETURN QUERY
  WITH width AS (SELECT $5::integer AS plans,$1::jsonb AS members), input AS MATERIALIZED (
    SELECT m.*,$2::bigint AS now,$3::text AS route_digest,$4::text[] AS catalogue_text_keys
    -- Composed Book pages have their own statement. This role binds exactly one observation.
    FROM width w CROSS JOIN LATERAL jsonb_to_record(w.members->0) m(slot integer,observation text,queried text,consumer text,
      physical_target text,incarnation text,execution_id text,start_id uuid,deadline bigint,page_id uuid,
      publication_job uuid,publication_bootstrap uuid,terminal_step uuid,terminal_root text)
    WHERE w.plans=1 AND jsonb_array_length(w.members)=1
  ),
  binding AS MATERIALIZED (
    SELECT i.slot,i.execution_id,i.start_id AS requested_start,i.deadline,o.partition_no,o.observation,o.registration,o.queried,o.covered,
      r.consumer,r.definition,r.physical_target,coalesce(attached.generation,r.coverage_generation) AS coverage_generation,
      t.incarnation,b.bootstrap,b.book_withdrawals,b.read_definition,b.consumer AS bootstrap_consumer,
      b.snapshot_kind,b.coverage_generation AS covered_generation,coalesce(attached.coverage_root,b.coverage_root) AS coverage_root,
      coalesce(attached.bootstrap,b.bootstrap) AS coverage_bootstrap,
      coalesce(attached.registration,o.registration) AS coverage_registration,

      pending_scope.keys AS pending_keys,
      false AS withdrawal_verified,false AS pending_verified,NULL::integer AS tag_change_keys,
      s.source_id,s.configuration,s.owner_epoch,s.route_digest,
      d.release_digest,d.capture,b.book_request_capture,d.dependency_keys,d.coverage_keys,
      -- Paged FINAL validates the tail as part of the ordered page_children.
      CASE WHEN pg.id IS NULL THEN e.execution END AS execution,
      CASE WHEN pg.id IS NULL THEN e.consumer_window END AS consumer_window,
      st.id AS start_id,st.start_generation,st.deadline AS start_deadline,
      pg.id AS page_id,pg.state AS page_state,pg.rounds AS page_rounds,pg.boundary,pg.boundary_consumed,pg.boundary_window,
      pg.charged AS page_charged,pg.ceiling AS page_ceiling,pg.tail AS page_tail,pg.tail_consumed
    -- Each observation names one row at every hop. Resolve those primary keys before evaluating
    -- the independent publication, lease and window witnesses on a fresh backend.
    FROM input i
    JOIN LATERAL (
      SELECT o.* FROM search.public_filter_observation o
      WHERE (o.partition_no,o.observation)=(0,i.observation) LIMIT 1
    ) o ON true
    JOIN LATERAL (
      SELECT b.* FROM semantic.public_filter_bootstrap b
      WHERE b.partition_no=0 AND b.bootstrap=
        CASE WHEN o.consumer_bootstrap ~ '^0:[0-9a-f-]{36}$' THEN substr(o.consumer_bootstrap,3)::uuid END LIMIT 1
    ) b ON true
    /* semantic.population-owner-binding */
    JOIN LATERAL (
      SELECT r.* FROM search.public_filter_registration r
      WHERE (r.partition_no,r.id)=(o.partition_no,o.registration) LIMIT 1
    ) r ON true
    JOIN LATERAL (
      SELECT t.* FROM search.public_filter_target t
      WHERE (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target) LIMIT 1
    ) t ON true
    JOIN LATERAL (
      SELECT d.* FROM semantic.public_filter_read_definition d
      WHERE (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition) LIMIT 1
    ) d ON true
    JOIN LATERAL (
      SELECT s.* FROM semantic.public_filter_source s
      WHERE (s.partition_no,s.source_id,s.configuration)=(d.partition_no,d.source_id,d.configuration) LIMIT 1
    ) s ON true
    JOIN LATERAL (
      SELECT p.* FROM core.partition p
      WHERE p.partition_no=s.partition_no AND p.epoch=s.owner_epoch AND p.write_state='active' LIMIT 1
    ) p ON true
    LEFT JOIN LATERAL (
      SELECT proof.* FROM semantic.discovery_book_original_binding(
          r.physical_target,t.incarnation,r.id,b.read_definition,b.coverage_publication
        ) proof WHERE b.book_request_capture IS NOT NULL AND r.physical_target ~ 'discovery-g[1-9][0-9]*$'
    ) attached ON true
    /* semantic.end-population-owner-binding */
    CROSS JOIN LATERAL (
      SELECT d.coverage_keys || coalesce(attached.coverage_keys,'{}'::text[])
        || CASE WHEN (attached.job IS NOT NULL AND r.physical_target !~ 'discovery-g[1-9][0-9]*$') OR '["scope","catalogue-text"]'=ANY(d.coverage_keys)
           THEN i.catalogue_text_keys ELSE '{}'::text[] END AS keys
    ) pending_scope

    LEFT JOIN LATERAL (
      SELECT e.* FROM search.public_filter_execution e
      WHERE (e.partition_no,e.observation,e.id)=(o.partition_no,o.observation,i.execution_id) LIMIT 1
    ) e ON true
    LEFT JOIN LATERAL (
      SELECT st.* FROM semantic.public_filter_population_start st
      WHERE st.partition_no=o.partition_no AND st.id=i.start_id LIMIT 1
    ) st ON true
    LEFT JOIN LATERAL (
      SELECT pg.* FROM search.public_filter_coverage_page pg
      WHERE (pg.partition_no,pg.id)=(o.partition_no,coalesce(i.page_id,e.page_id)) LIMIT 1
    ) pg ON true
    LEFT JOIN LATERAL (
      SELECT f.* FROM search.public_filter_reference f
      WHERE (f.partition_no,f.observation,f.token)=(pg.partition_no,pg.observation,pg.reference_token) AND f.expires_at>i.now LIMIT 1
    ) f ON true
    WHERE ((SELECT plans FROM width)=1 OR (pg.id IS NOT NULL AND pg.deadline=i.deadline AND pg.deadline>i.now
        AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL
        AND semantic.public_filter_native_json(d.capture::jsonb)->'bookTypeList'='true'::jsonb))
      AND o.state='open' AND o.expires_at>i.now AND o.queried=i.queried
      AND r.state='active' AND r.consumer=i.consumer AND r.physical_target=i.physical_target AND t.incarnation=i.incarnation
      AND b.coverage_publication IS NOT NULL AND b.book_withdrawals IS NULL AND b.bootstrap=$7::uuid AND b.snapshot_kind='pit' AND b.state='adopted' AND b.queried=o.observation AND b.owner_epoch=p.epoch AND b.coverage_generation IS NOT NULL
      AND b.book_request_capture IS NOT NULL AND o.observation='0:'||b.bootstrap::text
      AND attached.job=b.coverage_publication AND attached.generation>=b.coverage_generation
      AND b.coverage_generation>=attached.covered_generation
      AND CASE WHEN EXISTS (SELECT FROM core.subject_subscription_v1 WHERE bootstrap=attached.bootstrap)
        THEN EXISTS (SELECT FROM search.public_filter_original_home(o.partition_no,attached.registration,attached.bootstrap,4095)
          WHERE root=attached.coverage_root)
        ELSE true END
      AND s.route_digest=i.route_digest AND d.coverage_keys IS NOT NULL
      AND (EXISTS (SELECT 1 FROM semantic.definition_release WHERE route=0 AND digest=d.release_digest)
        OR EXISTS (SELECT 1 FROM semantic.release_composite WHERE digest=d.release_digest))
      AND (
        (i.publication_job IS NULL AND (i.execution_id IS NULL OR
          (e.id IS NOT NULL AND st.id IS NOT NULL
           AND (st.registration,st.observation,st.bootstrap,st.read_definition,st.consumer,
                st.covered_generation,st.owner_epoch)=
               (o.registration,o.observation,b.bootstrap,b.read_definition,r.consumer,b.coverage_generation,p.epoch))))
        OR EXISTS (
          SELECT 1 FROM semantic.public_filter_repair_step seal
          WHERE (seal.partition_no,seal.bootstrap,seal.execution,seal.step)=(0,b.bootstrap,e.id,i.terminal_step)
          AND i.publication_job=b.publication_job AND i.publication_bootstrap=b.bootstrap
            AND b.publication_observation=o.observation AND b.publication_execution=e.id
            AND b.snapshot_kind='prepared' AND e.page_id IS NULL AND e.consumer_window IS NULL
            AND seal.complete AND seal.verified_root=i.terminal_root AND seal.verified_next IS NULL AND seal.ack_after=4096
        )
      )
      AND ((pg.id IS NULL AND i.page_id IS NULL AND e.page_id IS NULL)
        OR ((pg.observation,pg.registration,pg.definition,pg.consumer)=
          (o.observation,o.registration,r.definition,r.consumer)
          AND f.token IS NOT NULL
          AND ((i.execution_id IS NULL AND pg.id=i.start_id
            AND pg.state='planned' AND pg.deadline=i.deadline AND pg.rounds=0 AND pg.pending IS NULL)
          OR (i.execution_id IS NOT NULL AND pg.id=st.id AND pg.state IN ('sealed','finished')
            AND pg.pending IS NULL AND pg.tail=e.id AND pg.tail_consumed IS NOT NULL AND pg.rounds BETWEEN 1 AND 3))))
  ), scopes AS MATERIALIZED (
    -- Compare the controls resolved from every immutable child. In particular, a
    -- newer covered cut or a different withdrawal proof cannot stand in for an older one.
    SELECT DISTINCT partition_no,coverage_registration,coverage_bootstrap,coverage_root,coverage_generation,owner_epoch,
      covered_generation,start_generation,book_withdrawals,pending_keys,withdrawal_verified,pending_verified,
      least(covered_generation,coalesce(start_generation,covered_generation)) AS since
    FROM binding
  ), population AS MATERIALIZED (
    SELECT scope.* FROM scopes scope WHERE (SELECT count(*) FROM scopes)=1
      AND (SELECT count(*) FROM binding)=(SELECT plans FROM width)
      -- Book PIT plans retain min(600,6*slots+3), whose integer quotient by six is slots.
      AND ((SELECT plans FROM width)=1 OR (SELECT sum(page_ceiling/6) FROM binding)<=$6::integer)
      -- A withdrawn ID can be completely absent from the PIT. Its original home
      -- still participates in the independent start and final owner checks.
      /* semantic.book-withdrawals */
      AND CASE WHEN scope.withdrawal_verified THEN true ELSE NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(scope.book_withdrawals) w(home integer,epoch integer,route integer,id uuid,visibility text,revision text)
        LEFT JOIN core.partition owner ON owner.partition_no=w.home
        LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=w.home
        LEFT JOIN semantic.subject s ON (s.route,s.subject_id)=(w.route,w.id)
        WHERE owner.write_state IS DISTINCT FROM 'active' OR owner.epoch IS DISTINCT FROM w.epoch
          OR n.owner_epoch IS DISTINCT FROM w.epoch OR n.population_fenced IS DISTINCT FROM false
          OR s.visibility IS DISTINCT FROM w.visibility OR s.security_revision::text IS DISTINCT FROM w.revision
      ) END
      /* semantic.end-book-withdrawals */
  ), pending AS MATERIALIZED (
    -- The exact complete compiler closure is persisted by the original definition
    -- writer. LIMIT precedes every receiver-summary or own-row lookup.
    SELECT 1 FROM population scope
    WHERE CASE WHEN scope.pending_verified THEN false ELSE EXISTS (
      SELECT 1 FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(scope.pending_keys)
    ) END
  ), fenced AS MATERIALIZED (
    SELECT 1 WHERE CASE
      WHEN EXISTS(SELECT 1 FROM pending) OR EXISTS(SELECT 1 FROM population WHERE withdrawal_verified) THEN false
      ELSE EXISTS(SELECT 1 FROM semantic.public_filter_privacy_head WHERE population_fenced)
    END
  ), behind AS MATERIALIZED (
    SELECT h.source_home,h.source_epoch FROM (SELECT * FROM population WHERE NOT withdrawal_verified) b
    CROSS JOIN LATERAL (
      SELECT source_home,source_epoch FROM semantic.public_filter_effective_homes(
        b.coverage_registration,b.coverage_bootstrap,NULL,CASE WHEN b.book_withdrawals IS NULL THEN 1 ELSE 9 END) h
      WHERE semantic.public_filter_book_withdrawal_covers(h,b.coverage_bootstrap,b.book_withdrawals) IS NOT TRUE
      ORDER BY source_home LIMIT 1
    ) h WHERE NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
  ), changed AS MATERIALIZED (
    SELECT h.source_home,h.source_epoch FROM population b
    CROSS JOIN LATERAL (
      SELECT source_home,source_epoch FROM search.public_filter_first_change_v1(b.coverage_registration,b.since) h
    ) h WHERE NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
      AND NOT EXISTS(SELECT 1 FROM behind)
  ), heads AS MATERIALIZED (
    SELECT 'pending'::text AS phase,h.source_home,h.source_epoch,
      n.owner_epoch AS current_epoch,n.position::text,n.population_fenced
    FROM behind h LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=h.source_home
    UNION ALL
    SELECT 'changed',h.source_home,h.source_epoch,n.owner_epoch,n.position::text,n.population_fenced
    FROM changed h LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=h.source_home
  )
  , checked AS MATERIALIZED (
         SELECT b.*,NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
           AND NOT EXISTS(SELECT 1 FROM heads) AS admitted,'[]'::jsonb AS page_children,
           0 AS own_homes,false AS own_book_baseline_lookup,false AS own_book_baseline_used,
      false AS own_book_head_lookup,0 AS own_book_heads_reused,0 AS own_subjects,0 AS own_births
         FROM binding b WHERE b.execution_id IS NULL AND EXISTS(SELECT 1 FROM population)
       )
  , inserted AS (
    INSERT INTO semantic.public_filter_population_start
      (partition_no,id,registration,observation,bootstrap,read_definition,consumer,
       covered_generation,start_generation,owner_epoch,deadline)
    SELECT partition_no,requested_start,registration,observation,bootstrap,read_definition,consumer,
      covered_generation,coverage_generation,owner_epoch,deadline FROM checked WHERE admitted AND execution_id IS NULL
    RETURNING id
  ), started_page AS (
    UPDATE search.public_filter_coverage_page pg SET state='open',revision=revision+1
    FROM inserted i WHERE (pg.partition_no,pg.id)=(0,i.id) AND pg.state='planned'
    RETURNING pg.id
  ), finished_page AS (
    UPDATE search.public_filter_coverage_page pg SET state='finished',revision=revision+1
    FROM checked b WHERE (pg.partition_no,pg.id)=(b.partition_no,b.page_id)
      AND b.admitted AND b.execution_id IS NOT NULL AND pg.state='sealed'
    RETURNING pg.id
  )
  , receipt AS (
  SELECT b.*,EXISTS(SELECT 1 FROM pending) AS pending,EXISTS(SELECT 1 FROM fenced) AS fenced,
    i.id::text AS inserted_start,s.id::text AS started_page,f.id::text AS finished_page,
    coalesce((SELECT jsonb_agg(to_jsonb(h)) FROM heads h),'[]'::jsonb) AS heads
  FROM checked b LEFT JOIN inserted i ON i.id=b.requested_start
  LEFT JOIN started_page s ON s.id=b.page_id LEFT JOIN finished_page f ON f.id=b.page_id
  ORDER BY b.slot
  )
  SELECT to_jsonb(r) || jsonb_build_object(
    'deadline',r.deadline::text,
    'coverage_generation',r.coverage_generation::text,
    'covered_generation',r.covered_generation::text,
    'start_generation',r.start_generation::text,
    'start_deadline',r.start_deadline::text
  ) FROM receipt r;
END;
$_$;
