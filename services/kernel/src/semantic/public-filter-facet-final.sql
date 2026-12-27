/* semantic.privacy-final */
-- The independent statement population has no published parent, subscription,
-- hit window or withdrawal proof. Read its exact baseline and support keys.
WITH binding AS MATERIALIZED (
  SELECT o.partition_no,o.observation,o.registration,o.queried,o.covered,r.consumer,r.definition,
    r.coverage_generation,t.incarnation,b.bootstrap,b.read_definition,b.consumer AS bootstrap_consumer,
    b.snapshot_kind,b.coverage_generation AS covered_generation,b.coverage_root,
    s.source_id,s.configuration,s.owner_epoch,s.route_digest,d.release_digest,d.capture,
    d.dependency_keys,d.coverage_keys,
    d.coverage_keys || CASE WHEN '["scope","catalogue-text"]'=ANY(d.coverage_keys)
      THEN :text_keys::text[] ELSE '{}'::text[] END AS pending_keys,
    st.id AS start_id,st.start_generation,st.deadline AS start_deadline,
    e.execution,e.consumer_window,e.page_id,b.book_withdrawals,b.book_request_capture,
    semantic.public_filter_native_json(e.execution::jsonb)->'ownRows' AS support
  FROM search.public_filter_observation o
  JOIN semantic.public_filter_bootstrap b ON b.partition_no=o.partition_no AND b.bootstrap=:bootstrap::uuid
    AND o.consumer_bootstrap='0:'||b.bootstrap::text AND b.queried=o.observation
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(o.partition_no,r.physical_target)
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(o.partition_no,b.read_definition)
  JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=
    (o.partition_no,d.source_id,d.configuration)
  JOIN core.partition p ON p.partition_no=s.partition_no AND p.epoch=s.owner_epoch AND p.write_state='active'
  JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=
    (o.partition_no,o.registration,b.bootstrap)
  JOIN search.public_filter_coverage_baseline last_home ON
    (last_home.partition_no,last_home.registration,last_home.bootstrap,last_home.source_home)=
    (o.partition_no,o.registration,b.bootstrap,4095) AND last_home.root=c.root
  JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=
    (o.partition_no,o.observation,:execution::text)
  JOIN semantic.public_filter_population_start st ON st.partition_no=o.partition_no AND st.id=:start_id::uuid
    AND (st.registration,st.observation,st.bootstrap,st.read_definition,st.consumer,st.covered_generation,st.owner_epoch)=
        (o.registration,o.observation,b.bootstrap,d.read_definition,r.consumer,b.coverage_generation,p.epoch)
  WHERE o.partition_no=0 AND o.observation=:observation::text AND o.queried=:queried::text
    AND o.state='open' AND o.expires_at>:now_ms::bigint AND e.page_id IS NULL AND e.consumer_window IS NULL
    AND r.state='active' AND r.consumer=:consumer::text AND r.definition=:definition::text
    AND r.physical_target=:physical_target::text AND t.incarnation=:incarnation::text
    AND b.state='adopted' AND b.owner_epoch=p.epoch AND b.snapshot_kind='prepared'
    AND b.coverage_publication IS NULL AND b.publication_job IS NULL AND b.book_request_capture IS NULL
    AND b.book_withdrawals IS NULL AND b.account_after=4096 AND b.coverage_sealed AND b.coverage_after=4096
    AND c.population_protocol=1 AND c.ack_protocol=0 AND c.after_home=4096
    AND c.root=b.coverage_root AND c.generation=b.coverage_generation AND c.definition=d.read_definition
    AND c.consumer=r.consumer AND s.route_digest=:route_digest::text AND d.coverage_keys IS NOT NULL
    AND d.capture=:capture::text AND NOT EXISTS(SELECT FROM core.subject_subscription_v1 WHERE bootstrap=b.bootstrap)
    AND (EXISTS(SELECT FROM semantic.definition_release WHERE route=0 AND digest=d.release_digest)
      OR EXISTS(SELECT FROM semantic.release_composite WHERE digest=d.release_digest))
), covered AS MATERIALIZED (
  SELECT b.*,
    EXISTS(SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(b.pending_keys)) AS pending,
    EXISTS(SELECT FROM semantic.public_filter_privacy_head WHERE population_fenced) AS fenced,
    EXISTS(SELECT FROM search.public_filter_coverage_home h
      WHERE (h.partition_no,h.registration)=(b.partition_no,b.registration) AND h.behind) AS behind
  FROM binding b
  WHERE jsonb_typeof(b.support)='array' AND jsonb_array_length(b.support) BETWEEN 1 AND 42
    AND 64+cardinality(b.pending_keys)+5*2*jsonb_array_length(b.support)<=1000
), changed AS MATERIALIZED (
  SELECT 'changed'::text AS phase,k.source_home,k.source_epoch,n.owner_epoch AS current_epoch,
    n.position::text,n.population_fenced
  FROM covered b
  CROSS JOIN LATERAL search.public_filter_first_change_v1(b.registration,least(b.covered_generation,b.start_generation)) k
  LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=k.source_home
  WHERE NOT b.pending AND NOT b.fenced AND NOT b.behind
), own_keys AS MATERIALIZED (
  SELECT DISTINCT k.id,(('x'||substr(k.id,25,4))::bit(16)::integer >> 4) AS home
  FROM covered b
  CROSS JOIN LATERAL jsonb_array_elements(b.support) r
  CROSS JOIN LATERAL (VALUES (r->>'original'),(r->>'terminal')) k(id)
  WHERE NOT b.pending AND NOT b.fenced AND NOT b.behind AND NOT EXISTS(SELECT FROM changed)
), homes AS MATERIALIZED (
  SELECT h.home,v.source_epoch,v.source_position,n.position AS head_position,
    n.owner_epoch=v.source_epoch AND NOT n.population_fenced AS current
  FROM (SELECT DISTINCT home FROM own_keys) h CROSS JOIN covered b
  LEFT JOIN LATERAL (
    SELECT source_epoch,source_position FROM search.public_filter_coverage_baseline
    WHERE (partition_no,registration,bootstrap,source_home)=(0,b.registration,b.bootstrap,h.home) LIMIT 1
  ) v ON true
  LEFT JOIN LATERAL (
    SELECT owner_epoch,position,population_fenced FROM semantic.public_filter_privacy_head
    WHERE partition_no=h.home LIMIT 1
  ) n ON true
), subjects AS MATERIALIZED (
  SELECT k.id,h.home,h.source_epoch,h.head_position,
    h.current AND v.owner_epoch=h.source_epoch AND v.position<=h.source_position AS current,
    h.current AND v.owner_epoch=h.source_epoch AND v.position>h.source_position AND v.position<=h.head_position AS moved
  FROM own_keys k LEFT JOIN homes h ON h.home=k.home
  LEFT JOIN LATERAL (
    SELECT owner_epoch,position FROM semantic.public_filter_privacy_subject
    WHERE (partition_no,subject_id)=(k.home,k.id::uuid) LIMIT 1
  ) v ON true
), moved_subject AS (
  -- An edit to another property can move a contributor or label without
  -- changing this filter. Missing evidence still only withholds the page.
  SELECT 'changed'::text AS phase,'returned_subject'::text AS scope,
    home AS source_home,source_epoch,source_epoch AS current_epoch,
    head_position::text AS position,false AS population_fenced
  FROM subjects WHERE moved ORDER BY home LIMIT 1
)
SELECT b.*,0::integer AS slot,0::integer AS own_births,
  coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM changed c),
    (SELECT jsonb_agg(to_jsonb(m)) FROM moved_subject m),'[]'::jsonb) AS heads,
  (SELECT count(*)::integer FROM homes) AS own_homes,
  (SELECT count(*)::integer FROM subjects) AS own_subjects,
  NOT b.behind AND EXISTS(SELECT FROM subjects)
    AND NOT EXISTS(SELECT FROM subjects WHERE current IS NOT TRUE) AS admitted
FROM covered b LIMIT 1;
