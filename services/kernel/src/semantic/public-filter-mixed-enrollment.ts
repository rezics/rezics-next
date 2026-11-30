const mixedEnrollmentCandidates = `WITH definition AS MATERIALIZED (
  SELECT d.*,p.epoch,p.position,CASE WHEN d.mixed_repair_domain IS NOT NULL
    THEN jsonb_build_array('repair-domain-v1',d.mixed_repair_domain)
    ELSE semantic.public_filter_mixed_page_scope(d.capture) END AS scope,
    semantic.public_filter_mixed_consumer_for_definition($2,d.read_definition,'00000000-0000-0000-0000-000000000000') AS consumer_scope
  FROM semantic.public_filter_read_definition d
  JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(d.partition_no,d.source_id,d.configuration)
  JOIN core.partition p ON p.partition_no=s.partition_no AND p.epoch=s.owner_epoch AND p.write_state='active'
  WHERE (d.partition_no,d.read_definition)=(0,$1::uuid) AND '["domain","accounts"]'=ANY(d.coverage_keys)
), identity AS MATERIALIZED (
  SELECT d.*, 'mixed-enrollment:'||encode(sha256(convert_to(jsonb_build_array(d.source_id,d.configuration,d.release_digest,
    d.epoch,
    CASE WHEN d.mixed_repair_domain IS NULL THEN d.coverage_keys ELSE ARRAY(SELECT DISTINCT k COLLATE "C" FROM unnest(d.coverage_keys) k ORDER BY 1) END,
    CASE WHEN d.mixed_repair_domain IS NULL THEN d.dependency_keys ELSE
      coalesce((SELECT jsonb_agg(k ORDER BY k) FROM (SELECT DISTINCT k FROM jsonb_array_elements(d.dependency_keys) k) keys),'[]'::jsonb) END,
    d.scope,d.consumer_scope::jsonb)::text,'UTF8')),'hex') AS key
  FROM definition d WHERE d.scope IS NOT NULL AND d.consumer_scope IS NOT NULL
), retained AS MATERIALIZED (
  -- Once enrollment finishes, the same donor still owns its bounded repair until the receiver acknowledges the root.
  SELECT b.bootstrap,b.read_definition,b.consumer,b.state,coalesce(seal.complete,false) AS sealed
  FROM identity i JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.request_key)=(0,i.key)
    AND b.request_key LIKE 'mixed-enrollment:%' AND b.state IN ('begun','adopted') AND b.coverage_publication IS NULL
  JOIN LATERAL (SELECT semantic.public_filter_mixed_consumer_for_definition($2,i.read_definition,b.read_definition) AS consumer) candidate ON true
  JOIN search.public_filter_registration r ON (r.partition_no,r.physical_target)=(0,$3) AND r.state='active'
    AND md5(r.consumer)=md5(candidate.consumer) AND r.consumer=candidate.consumer
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(0,r.physical_target) AND t.incarnation=$4
  LEFT JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
    AND h.baseline_bootstrap=b.bootstrap
  LEFT JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried) AND o.state='open'
    AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text AND o.consumer_work IS NOT NULL
  LEFT JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,h.acknowledged_execution)
    AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.complete AND seal.ack_after=4096
  WHERE (b.state='begun' AND r.consumer_work IS NOT NULL AND r.consumer_bootstrap='0:'||b.bootstrap::text)
     OR (b.state='adopted' AND h.baseline_bootstrap IS NOT NULL AND o.observation IS NOT NULL AND
       (seal.complete IS NULL OR EXISTS (SELECT FROM search.discovery_generation g WHERE g.partition_no=0
          AND g.prefix=regexp_replace($3,'discovery-g[1-9][0-9]*$','') AND g.prefix||'discovery-g'||g.generation::text=$3
          AND g.index_uuid=$4 AND g.state IN ('populating','replaying','reconciling','ready'))))
  LIMIT 1
), capturing AS MATERIALIZED (
  SELECT b.bootstrap,b.read_definition,b.consumer,b.state FROM identity i
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.request_key)=(0,i.key)
  WHERE b.state='capturing' AND NOT EXISTS (SELECT FROM retained)
), legacy AS MATERIALIZED (
  -- Adopt a compatible, already running job only through its actual native registration.
  SELECT b.bootstrap,b.read_definition,b.consumer,b.state
  FROM identity i JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.source_id,d.configuration,d.release_digest)=
    (i.partition_no,i.source_id,i.configuration,i.release_digest) AND '["domain","accounts"]'=ANY(d.coverage_keys)
    AND ((d.mixed_repair_domain IS NOT NULL AND i.mixed_repair_domain IS NOT NULL
      AND md5((d.mixed_repair_domain->'kinds')::text)=md5((i.mixed_repair_domain->'kinds')::text)
      AND d.mixed_repair_domain->'kinds'=i.mixed_repair_domain->'kinds'
      AND (d.mixed_repair_domain->'complete'='true'::jsonb OR i.mixed_repair_domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> i.coverage_keys AND d.dependency_keys @> i.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(i.dependency_keys) required WHERE NOT EXISTS
        (SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required)))
      OR (i.mixed_repair_domain IS NULL AND d.coverage_keys=i.coverage_keys AND d.dependency_keys=i.dependency_keys
        AND md5(semantic.public_filter_mixed_page_scope(d.capture)::text)=md5(i.scope::text)
        AND semantic.public_filter_mixed_page_scope(d.capture)=i.scope))
  JOIN LATERAL (SELECT semantic.public_filter_mixed_consumer_for_definition($2,i.read_definition,d.read_definition) AS consumer) c ON true
  JOIN search.public_filter_registration r ON (r.partition_no,r.physical_target)=(0,$3) AND r.state='active'
    AND md5(r.consumer)=md5(c.consumer) AND r.consumer=c.consumer
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(0,r.physical_target) AND t.incarnation=$4
  LEFT JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
  CROSS JOIN LATERAL (VALUES
    (CASE WHEN r.consumer_bootstrap ~ '^0:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
       AND r.consumer_work IS NOT NULL THEN substring(r.consumer_bootstrap from 3)::uuid END),
    (h.baseline_bootstrap)
  ) locator(bootstrap)
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,locator.bootstrap)
    AND b.read_definition=d.read_definition AND b.owner_epoch=i.epoch AND b.snapshot_kind='pit'
    AND b.request_key IS DISTINCT FROM i.key AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  LEFT JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried) AND o.registration=r.id
    AND o.consumer_bootstrap='0:'||b.bootstrap::text AND o.state='open' AND o.consumer_work IS NOT NULL
  WHERE NOT EXISTS (SELECT FROM retained) AND (b.state<>'capturing' OR NOT EXISTS (SELECT FROM capturing))
    AND ((b.state IN ('capturing','begun') AND r.consumer_bootstrap='0:'||b.bootstrap::text AND r.consumer_work IS NOT NULL)
      OR (b.state='adopted' AND o.observation IS NOT NULL AND h.baseline_bootstrap=b.bootstrap AND NOT EXISTS (
        SELECT FROM semantic.public_filter_repair_step seal
        WHERE (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,h.acknowledged_execution)
          AND seal.complete AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.ack_after=4096)))
  ORDER BY (b.state='adopted') DESC,(b.state='begun') DESC,b.account_after DESC,b.bootstrap
  LIMIT 1
)`;

export const readMixedEnrollment = `/* semantic.native-keyed:15:24 */ ${mixedEnrollmentCandidates}
SELECT bootstrap::text,consumer FROM retained
UNION ALL SELECT bootstrap::text,consumer FROM legacy
UNION ALL SELECT bootstrap::text,consumer FROM capturing WHERE NOT EXISTS (SELECT FROM legacy)`;

export const electMixedEnrollment = `/* semantic.native-keyed:15:24:1 */ ${mixedEnrollmentCandidates}, elected AS (
  -- The partial unique key elects one concurrent native capture across equivalent registrations.
  INSERT INTO semantic.public_filter_bootstrap
    (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,owner_epoch,source_position,state,account_after)
  SELECT partition_no,$5::uuid,read_definition,key,$6,'pit',pg_current_snapshot(),epoch,position,'capturing',0
  FROM identity WHERE NOT EXISTS (SELECT FROM retained) AND NOT EXISTS (SELECT FROM capturing) AND NOT EXISTS (SELECT FROM legacy)
  ON CONFLICT(partition_no,request_key) WHERE state='capturing'
  DO UPDATE SET request_key=EXCLUDED.request_key
  RETURNING bootstrap,read_definition,consumer,state
), owner AS (
  SELECT * FROM capturing WHERE NOT EXISTS (SELECT FROM legacy) UNION ALL SELECT * FROM elected
)
SELECT bootstrap::text,read_definition::text,consumer,state,sealed,false AS needs_work FROM retained
UNION ALL SELECT bootstrap::text,read_definition::text,consumer,state,false,false FROM legacy
UNION ALL
SELECT e.bootstrap::text,e.read_definition::text,e.consumer,e.state,false,
  e.read_definition<>$1 AND NOT EXISTS (
    SELECT FROM search.public_filter_registration r WHERE (r.partition_no,r.physical_target)=(0,$3) AND r.state='active'
      AND md5(r.consumer)=md5(semantic.public_filter_mixed_consumer_for_definition($2,$1,e.read_definition))
      AND r.consumer=semantic.public_filter_mixed_consumer_for_definition($2,$1,e.read_definition)
      AND r.consumer_bootstrap='0:'||e.bootstrap::text AND r.consumer_work IS NOT NULL
  ) AS needs_work
FROM owner e`;
