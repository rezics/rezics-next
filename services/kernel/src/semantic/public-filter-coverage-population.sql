/* semantic.privacy-role */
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
    c.legacy_population_clock,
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
    /* semantic.attached-coverage */
    SELECT proof.* FROM semantic.public_filter_published_coverage(
      r.physical_target,t.incarnation,b.read_definition,b.coverage_publication,i.catalogue_text_keys
    ) proof WHERE b.coverage_publication IS NOT NULL AND r.physical_target !~ 'discovery-g[1-9][0-9]*$'
    /* semantic.mixed-coverage */
    UNION ALL
    SELECT proof.* FROM semantic.public_filter_mixed_coverage(
      r.physical_target,t.incarnation,b.read_definition,b.coverage_publication,r.consumer
    ) proof WHERE b.coverage_publication IS NOT NULL AND r.physical_target ~ 'discovery-g[1-9][0-9]*$'
    /* semantic.end-attached-coverage */
  ) attached ON true
  /* semantic.end-population-owner-binding */
  CROSS JOIN LATERAL (
    SELECT d.coverage_keys || coalesce(attached.coverage_keys,'{}'::text[])
      || CASE WHEN (attached.job IS NOT NULL AND r.physical_target !~ 'discovery-g[1-9][0-9]*$') OR '["scope","catalogue-text"]'=ANY(d.coverage_keys)
         THEN i.catalogue_text_keys ELSE '{}'::text[] END AS keys
  ) pending_inputs
  CROSS JOIN LATERAL (
    -- Each immutable definition already has unique keys. Reuse a complete set
    -- directly, including a broader mixed parent, before merging extra inputs.
    SELECT CASE
      WHEN attached.coverage_keys @> pending_inputs.keys THEN attached.coverage_keys
      WHEN d.coverage_keys @> pending_inputs.keys THEN d.coverage_keys
      ELSE ARRAY(SELECT DISTINCT k COLLATE "C" FROM unnest(pending_inputs.keys) AS input(k) ORDER BY 1)
    END AS keys
  ) pending_scope
  /* semantic.population-original */
  JOIN LATERAL (
    /* semantic.coverage-preparation */
    SELECT c.partition_no,c.registration,c.bootstrap,c.root,c.generation,c.definition,c.consumer,
      c.after_home,c.population_protocol,c.ack_protocol,c.legacy_population_clock
    FROM search.public_filter_coverage_preparation c
    WHERE (c.partition_no,c.registration,c.bootstrap)=
      (o.partition_no,coalesce(attached.registration,o.registration),coalesce(attached.bootstrap,b.bootstrap))
      /* semantic.preparation-fallback */
    LIMIT 1
    /* semantic.end-coverage-preparation */
  ) c ON true
  JOIN LATERAL (
    SELECT original.root FROM search.public_filter_original_home(c.partition_no,c.registration,c.bootstrap,4095) original
    WHERE original.root=c.root LIMIT 1
  ) last_home ON true
  /* semantic.end-population-original */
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
    /* semantic.fresh-original */
    AND o.book_rank_copy_cut IS NULL AND b.book_rank_predicate IS NULL
    AND (r.physical_target ~ 'discovery-g[1-9][0-9]*$' OR (
      pg.id=i.start_id AND pg.deadline=i.deadline AND pg.deadline>i.now AND pg.ceiling/6<=$6::integer
      AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL
      AND b.book_withdrawals IS NULL AND b.book_request_capture IS NULL
      AND semantic.public_filter_native_json(d.capture::jsonb)->'bookTypeList'='true'::jsonb))
    /* semantic.end-fresh-original */
    AND o.state='open' AND o.expires_at>i.now AND o.queried=i.queried
    AND r.state='active' AND r.consumer=i.consumer AND r.physical_target=i.physical_target AND t.incarnation=i.incarnation
    AND b.state='adopted' AND b.queried=o.observation AND b.owner_epoch=p.epoch AND b.coverage_generation IS NOT NULL
    /* semantic.population-preparation-binding */
    AND (b.book_request_capture IS NULL OR (o.observation='0:'||b.bootstrap::text
      AND semantic.discovery_book_request_parent_current(
        r.physical_target,t.incarnation,r.id,b.read_definition,b.coverage_publication)))
    AND c.after_home=4096 AND c.population_protocol=1
    AND (
      (b.coverage_publication IS NULL AND b.account_after=4096 AND b.coverage_sealed AND b.coverage_after=4096
       AND c.root=b.coverage_root AND c.generation=b.coverage_generation AND c.definition=d.read_definition AND c.consumer=r.consumer
       AND (c.ack_protocol=0 OR EXISTS (
         SELECT FROM semantic.public_filter_ack_origin(r.id,b.bootstrap) m
         WHERE (m.job,m.observation,m.execution,m.ack_after)=(b.publication_job,o.observation,b.publication_execution,4096)
       )))
      OR (attached.job=b.coverage_publication AND attached.generation>=b.coverage_generation
          AND b.coverage_generation>=attached.covered_generation
          AND c.root=attached.coverage_root AND c.generation=attached.covered_generation
          AND c.definition=attached.definition AND c.consumer=attached.consumer)
    )
    /* semantic.end-population-preparation-binding */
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
    AND (scope.pending_verified OR 64+cardinality(scope.pending_keys)+
      CASE WHEN EXISTS (SELECT FROM binding b WHERE b.physical_target ~ 'subjects-g[1-9][0-9]*$'
        AND b.coverage_bootstrap<>b.bootstrap AND b.dependency_keys @> '[{"kind":"property"}]'::jsonb)
        THEN 20 ELSE 0 END<=1000)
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
/* semantic.own-window */
, checked AS MATERIALIZED (
  SELECT b.*,checks.* FROM binding b CROSS JOIN LATERAL (
    WITH member AS MATERIALIZED (SELECT b.*),
    children AS MATERIALIZED (
      -- Separate exact-key paths: never enumerate the observation's prior history.
      SELECT * FROM (
        SELECT e.id,e.execution,e.consumer_window,e.page_ordinal,e.page_parent,e.page_consumed,e.page_size,e.page_raw,e.page_status
        FROM member b JOIN search.public_filter_execution e ON (e.partition_no,e.page_id)=(b.partition_no,b.page_id)
        WHERE b.page_id IS NOT NULL AND (SELECT execution_id FROM member) IS NOT NULL
          /* semantic.fresh-original */ AND e.observation=b.observation /* semantic.end-fresh-original */
          AND NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced) AND NOT EXISTS(SELECT 1 FROM heads)
        UNION ALL
        SELECT e.id,e.execution,e.consumer_window,e.page_ordinal,e.page_parent,e.page_consumed,e.page_size,e.page_raw,e.page_status
        FROM member b JOIN search.public_filter_execution e ON
          (e.partition_no,e.observation,e.id)=(b.partition_no,b.observation,(SELECT execution_id FROM member))
        WHERE b.page_id IS NULL AND (SELECT execution_id FROM member) IS NOT NULL
          AND NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced) AND NOT EXISTS(SELECT 1 FROM heads)
      ) actual ORDER BY page_ordinal LIMIT 3
    ), decoded AS MATERIALIZED (
      SELECT b.*,c.id AS child_id,c.page_ordinal,c.page_parent,c.page_consumed,c.page_size,c.page_status,
        semantic.public_filter_native_json(c.execution::jsonb) AS execution_value,
        semantic.public_filter_native_json(c.consumer_window::jsonb) AS window_value
      FROM member b CROSS JOIN children c
    ), decoded_own AS MATERIALIZED (
      -- Every original and terminal participates, including rejects and repeats.
      -- Decode the entire retained window before admitting any keyed control. Repeats
      -- remain in execution/raw accounting; a native control at this ONE snapshot is
      -- read once per exact key, rather than twice for every repeated original.
      SELECT k.id,
        coalesce(raw.key->>'owner'='accounts',false) AS account,
        coalesce((raw.key->>'owner',raw.key->>'kind') IN
          (('commerce','collection'),('content','review'),('content','realm'))
          AND raw.key->>'kind'=r.value->>'metadataKind'
          AND raw.key->>'id'=r.value->>'original' AND r.value->>'original'=r.value->>'terminal',false) AS metadata
      FROM decoded b CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(b.execution_value->'ownRows')='array' THEN b.execution_value->'ownRows' ELSE '[]'::jsonb END
      ) WITH ORDINALITY r(value,ordinality)
      CROSS JOIN LATERAL (VALUES (b.window_value->'raw'->(r.ordinality::integer-1)->'key')) raw(key)
      CROSS JOIN LATERAL (VALUES (r.value->>'original'),(r.value->>'terminal')) k(id)
    ), own_keys AS MATERIALIZED (
      SELECT DISTINCT id,account,
        CASE WHEN id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (('x'||substr(id,25,4))::bit(16)::integer >> 4) END AS source_home
      -- The retained mixed consumer rechecks metadata through the matching native owner at finish.
      -- Only Subject and Account keys address the controls below.
      FROM decoded_own WHERE NOT metadata
    ), home_keys AS MATERIALIZED (
      SELECT DISTINCT source_home FROM own_keys
    ), book_baseline_lookup AS MATERIALIZED (
      SELECT b.* FROM member b
      WHERE b.legacy_population_clock AND b.physical_target ~ 'discovery-g[1-9][0-9]*$'
        AND b.coverage_bootstrap<>b.bootstrap AND (SELECT count(*) FROM home_keys)>2
        AND (b.withdrawal_verified OR semantic.discovery_book_view_capture(b.capture))
        AND NOT EXISTS (SELECT 1 FROM own_keys WHERE account)
    ), book_baseline AS MATERIALIZED (
      -- The named Book receipt replaces original baseline reads only. Its
      -- continuity clock preserves the original missing-row refusal.
      SELECT v.privacy_baseline_epochs AS epochs,v.privacy_baseline_positions AS positions,
        v.privacy_head_lineage,v.privacy_head_ranges
      FROM book_baseline_lookup b
      JOIN search.discovery_book_view v ON v.prefix=regexp_replace(b.physical_target,'discovery-g[1-9][0-9]*$','')
        AND (v.partition_no,v.prefix||'discovery-g'||v.generation::text,v.index_uuid,v.registration,v.bootstrap,
             v.release_digest,v.privacy_baseline_root)=
            (b.partition_no,b.physical_target,b.incarnation,b.coverage_registration,b.coverage_bootstrap,
             b.release_digest,b.coverage_root)
      JOIN search.public_filter_ack_home_clock clock ON (clock.bootstrap,clock.first_home,clock.width)=(v.bootstrap,0,4096)
        AND (clock.partition_no,clock.registration,clock.incarnation,clock.continuity)=
            (v.partition_no,v.registration,v.privacy_baseline_clock,v.privacy_baseline_continuity)
    ), book_head_lookup AS MATERIALIZED (
      SELECT privacy_head_lineage,privacy_head_ranges FROM book_baseline
      WHERE privacy_head_ranges IS NOT NULL AND (SELECT count(*) FROM home_keys)>6
    ), book_head_proof AS MATERIALIZED (
      SELECT original.privacy_head_ranges AS published,current.ranges AS live
      FROM book_head_lookup original
      CROSS JOIN LATERAL (
        SELECT proof.ranges FROM search.discovery_book_live_privacy() proof
        WHERE proof.lineage=original.privacy_head_lineage OFFSET 0
      ) current
    ), home_keys_with_proof AS MATERIALIZED (
      SELECT h.source_home,(
        substring(proof.published FROM 1+16*(h.source_home/32) FOR 16)=
        substring(proof.live FROM 1+16*(h.source_home/32) FOR 16)
      ) IS TRUE AS unchanged
      FROM home_keys h LEFT JOIN book_head_proof proof ON true
    ), priced AS MATERIALIZED (
      -- Reserve the actual distinct composite keys, including misses, before either
      -- native control relation is dispatched. No accepted prefix of an oversized
      -- window can become authority. The raw window itself remains fully charged.
      SELECT member.*,64 /* semantic.discovery-withdrawal-cost */
          +CASE WHEN member.physical_target ~ 'subjects-g[1-9][0-9]*$'
            AND member.coverage_bootstrap<>member.bootstrap AND member.dependency_keys @> '[{"kind":"property"}]'::jsonb
            THEN 4 + 2*least(8,jsonb_array_length(jsonb_path_query_array(
              member.dependency_keys,'$[*] ? (@.kind == "property")'))) ELSE 0 END
          +CASE WHEN withdrawal_verified THEN 0 ELSE 4*coalesce(jsonb_array_length(book_withdrawals),0) END
          +CASE WHEN pending_verified THEN 0 ELSE cardinality(pending_keys) END
          +(SELECT CASE WHEN count(*)=0 THEN 0 WHEN member.physical_target ~ 'discovery-g[1-9][0-9]*$'
            THEN 3+2*count(*) ELSE 12+3*count(*) END FROM home_keys)
          +2*(SELECT count(*) FROM book_baseline_lookup)
          +6*(SELECT count(*) FROM book_head_lookup)
          -(SELECT count(*) FROM home_keys_with_proof WHERE unchanged)
          -(SELECT count(*) FROM home_keys WHERE EXISTS (SELECT 1 FROM book_baseline))
          +(CASE WHEN book_withdrawals IS NULL THEN 2 ELSE 6 END)*(SELECT count(*) FROM own_keys WHERE NOT account) AS keys_used
      FROM member WHERE (SELECT execution_id FROM member) IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM decoded WHERE jsonb_typeof(execution_value->'ownRows') IS DISTINCT FROM 'array')
        AND (SELECT count(*) FROM decoded)=coalesce(page_rounds,1)
        AND NOT EXISTS (SELECT 1 FROM decoded WHERE page_id IS NOT NULL AND page_status IS DISTINCT FROM 'complete')
        AND NOT EXISTS (SELECT 1 FROM own_keys WHERE source_home IS NULL)
    ), budgeted AS MATERIALIZED (
      SELECT * FROM priced WHERE keys_used<=1000
    ), baselines(source_home,source_epoch,native_revision,native_claim_revision,source_position) AS MATERIALIZED (
      SELECT h.source_home,cut.epochs[h.source_home+1],NULL::bigint,NULL::bigint,cut.positions[h.source_home+1]
      FROM budgeted CROSS JOIN book_baseline cut CROSS JOIN home_keys h
      UNION ALL
      SELECT base.source_home,base.source_epoch,base.native_revision,base.native_claim_revision,base.source_position
      FROM (SELECT * FROM budgeted WHERE NOT EXISTS (SELECT 1 FROM book_baseline)) b
      CROSS JOIN LATERAL (
        -- The mixed publication resolver proves a legacy baseline. Subject publications
        -- may instead bind a subscription whose original cut lives on receiver pages.
        SELECT base.* FROM search.public_filter_coverage_baseline base
        WHERE b.physical_target ~ 'discovery-g[1-9][0-9]*$'
          AND (base.partition_no,base.registration,base.bootstrap)=(b.partition_no,b.coverage_registration,b.coverage_bootstrap)
          AND base.source_home=ANY(ARRAY(SELECT source_home FROM home_keys))
        UNION ALL
        SELECT original.* FROM search.public_filter_original_homes(b.partition_no,b.coverage_registration,b.coverage_bootstrap,
          ARRAY(SELECT source_home FROM home_keys)) original
        WHERE b.physical_target !~ 'discovery-g[1-9][0-9]*$'
      ) base
    ), home_control AS MATERIALIZED (
      SELECT h.source_home,n.position,
        CASE WHEN h.unchanged THEN base.source_epoch ELSE n.owner_epoch END AS owner_epoch,
        CASE WHEN h.unchanged THEN false ELSE n.population_fenced END AS population_fenced,
        base.source_epoch,base.native_revision,base.native_claim_revision,base.source_position,h.unchanged
      FROM home_keys_with_proof h CROSS JOIN budgeted b
      LEFT JOIN baselines base ON base.source_home=h.source_home
      LEFT JOIN LATERAL (
        SELECT owner_epoch,position,population_fenced FROM semantic.public_filter_privacy_head n
        WHERE NOT h.unchanged AND n.partition_no=h.source_home OFFSET 0
      ) n ON true
    ), subject_control AS MATERIALIZED (
      SELECT k.id,k.source_home,v.route,v.position,v.owner_epoch AS subject_epoch,h.source_epoch,h.source_position,
        b.book_withdrawals @> jsonb_build_array(jsonb_build_object('id',k.id)) AS withdrawn
      FROM own_keys k CROSS JOIN budgeted b JOIN home_control h ON h.source_home=k.source_home
      LEFT JOIN LATERAL (
        SELECT route,position,owner_epoch FROM semantic.public_filter_privacy_subject v
        WHERE (v.partition_no,v.subject_id)=(k.source_home,k.id::uuid) OFFSET 0
      ) v ON true
      WHERE NOT k.account
    )
    /* semantic.fresh-original */
    , newer AS MATERIALIZED (
      SELECT s.*,s.subject_epoch AS owner_epoch FROM subject_control s WHERE s.position>s.source_position
    ), copy_budget AS MATERIALIZED (
      -- A missing input, damaged receipt or unsuccessful lookup still consumes its
      -- full reservation. No partial roster can authorize a page over budget.
      SELECT b.*,n.total FROM budgeted b CROSS JOIN (SELECT count(*)::integer AS total FROM newer) n
      WHERE n.total>0 AND b.keys_used+5+14*n.total<=1000
        AND b.snapshot_kind='pit' AND b.coverage_bootstrap<>b.bootstrap AND b.book_withdrawals IS NULL
        AND b.book_request_capture IS NULL AND b.bootstrap=$8::uuid
        AND b.page_state='sealed' AND b.boundary IS NULL AND b.boundary_window IS NULL AND b.boundary_consumed=0
    ), opening AS MATERIALIZED (
      -- Reopen the exact snapshot recorded before physical PIT dispatch, never
      -- the later START transaction. Verify the exact bounded opening bytes and store.
      SELECT b.physical_target AS target,b.incarnation,b.release_digest AS digest,cut.native_snapshot AS opened
      FROM copy_budget b CROSS JOIN LATERAL (
        SELECT native_snapshot FROM semantic.public_filter_bootstrap
        WHERE (partition_no,bootstrap)=(b.partition_no,b.bootstrap) AND coverage_publication IS NOT NULL
          AND (/* semantic.store-lineage */ SELECT NULL::text)=$7::text
          AND (SELECT digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)=b.release_digest
        LIMIT 1
      ) cut
    ), raw_subjects AS MATERIALIZED (
      SELECT hit.value AS hit,own.value->>'original' AS id
      FROM decoded d CROSS JOIN LATERAL jsonb_array_elements(d.window_value->'raw') WITH ORDINALITY hit(value,ordinality)
      CROSS JOIN LATERAL (SELECT d.execution_value->'ownRows'->(hit.ordinality::integer-1)) own(value)
      WHERE own.value->>'original'=own.value->>'terminal' AND EXISTS(SELECT FROM opening)
    ), copies AS MATERIALIZED (
      SELECT s.id FROM opening i CROSS JOIN newer s JOIN home_control h ON h.source_home=s.source_home
      CROSS JOIN LATERAL (SELECT s.source_home AS home,s.id::uuid AS id) k
      WHERE EXISTS (
        /* semantic.positioned-original */ SELECT FROM semantic.subject t WHERE false
        AND EXISTS (
          SELECT FROM raw_subjects r WHERE r.id=s.id AND r.hit->>'index'=i.target
            AND CASE WHEN i.target ~ 'discovery-g[1-9][0-9]*$'
              THEN r.hit->'key' @> jsonb_build_object('owner','semantic','id',k.id,'kind',t.type,'route',t.route)
                AND r.hit->>'revision'=t.security_revision::text
              ELSE r.hit->>'id'=s.id AND r.hit->>'partition'=k.home::text
                AND r.hit->>'securityRevision'=t.security_revision::text END
        )
        OFFSET 0
      )
    )
    /* semantic.end-fresh-original */
    , admitted AS MATERIALIZED (
      SELECT b.* FROM member b WHERE NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
        AND NOT EXISTS(SELECT 1 FROM heads) AND ((SELECT execution_id FROM member) IS NULL
          OR EXISTS(SELECT 1 FROM budgeted))
        AND NOT EXISTS(SELECT 1 FROM home_control WHERE source_epoch IS NULL OR owner_epoch IS NULL
          OR population_fenced OR source_epoch<>owner_epoch)
        AND NOT EXISTS(SELECT 1 FROM own_keys k JOIN home_control h ON h.source_home=k.source_home
          WHERE k.account AND (h.native_revision IS NULL OR h.native_claim_revision IS NULL))
        AND NOT EXISTS(SELECT 1 FROM subject_control WHERE withdrawn OR position IS NULL OR subject_epoch IS NULL
          OR subject_epoch<>source_epoch OR (position>source_position AND NOT EXISTS (
            -- Creation seeds the current home privacy position even for a new ID.
            -- Only its original birth after the proven withdrawal can explain that position.
            SELECT 1 FROM jsonb_to_recordset(b.book_withdrawals) w(home integer,epoch integer,"position" bigint,command bigint)
            JOIN semantic.subject s ON (s.route,s.subject_id)=(subject_control.route,subject_control.id::uuid)
            JOIN editorial.write_basis birth ON (birth.partition_no,birth.transaction_id)=(w.home,s.recorded_transaction_id)
            WHERE (w.home,w.epoch,w.position)=(subject_control.source_home,subject_epoch,subject_control.position)
              AND birth.epoch=w.epoch AND birth.position>w.command
          )
          /* semantic.fresh-original */
          AND NOT EXISTS (SELECT FROM copies WHERE copies.id=subject_control.id)
          /* semantic.end-fresh-original */
          ))
    )
    SELECT EXISTS(SELECT 1 FROM admitted) AS admitted,
      /* semantic.subject-status */
      -- A finished private page already checked these exact rows at FINAL. Only
      -- a newer same-epoch Subject position can explain a subsequent own-row block.
      -- Return the current home head from the already charged controls.
      CASE WHEN b.page_state='finished' AND b.start_deadline>$2 AND b.snapshot_kind='pit'
        AND b.coverage_bootstrap=b.bootstrap AND b.coverage_registration=b.registration
        AND b.book_withdrawals IS NULL AND NOT EXISTS(SELECT FROM admitted)
        AND NOT EXISTS(SELECT FROM home_control WHERE source_epoch IS NULL OR source_position IS NULL
          OR owner_epoch IS DISTINCT FROM source_epoch OR population_fenced IS NOT FALSE OR position IS NULL)
        AND NOT EXISTS(SELECT FROM subject_control s JOIN home_control h USING(source_home)
          WHERE s.subject_epoch IS DISTINCT FROM s.source_epoch OR s.position IS NULL OR s.position>h.position)
        THEN (
          SELECT jsonb_build_object('phase','changed','scope','returned_subject','source_home',s.source_home,
            'source_epoch',s.source_epoch,'current_epoch',h.owner_epoch,'position',h.position::text,'population_fenced',false)
          FROM subject_control s JOIN home_control h USING(source_home)
          WHERE s.position>s.source_position ORDER BY s.source_home LIMIT 1
        )
      END AS moved_subject,
      /* semantic.end-subject-status */
      coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.page_ordinal) FROM children c),'[]'::jsonb) AS page_children,
      (SELECT count(*)::integer FROM home_control) AS own_homes,
      EXISTS (SELECT 1 FROM book_baseline_lookup) AS own_book_baseline_lookup,
      EXISTS (SELECT 1 FROM book_baseline) AS own_book_baseline_used,
      EXISTS (SELECT 1 FROM book_head_lookup) AS own_book_head_lookup,
      (SELECT count(*)::integer FROM home_control WHERE unchanged) AS own_book_heads_reused,
      (SELECT count(*)::integer FROM subject_control) AS own_subjects,
      /* semantic.fresh-original */
      coalesce((SELECT total FROM copy_budget),0) AS own_copies,
      /* semantic.end-fresh-original */
      (SELECT count(*)::integer FROM subject_control WHERE b.book_withdrawals IS NOT NULL AND position>source_position) AS own_births
  ) checks WHERE EXISTS (SELECT 1 FROM population)
)
/* semantic.end-own-window */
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
SELECT b.*,EXISTS(SELECT 1 FROM pending) AS pending,EXISTS(SELECT 1 FROM fenced) AS fenced,
  i.id::text AS inserted_start,s.id::text AS started_page,f.id::text AS finished_page,
  coalesce((SELECT jsonb_agg(to_jsonb(h)) FROM heads h),'[]'::jsonb) AS heads
FROM checked b LEFT JOIN inserted i ON i.id=b.requested_start
LEFT JOIN started_page s ON s.id=b.page_id LEFT JOIN finished_page f ON f.id=b.page_id
ORDER BY b.slot;
