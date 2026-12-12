/**
 * A fresh terminal read may extend an original mixed enrollment over complete,
 * uninterrupted registrations. The two native keys often live on different
 * homes. Each must descend from its own original head and be represented by
 * the same active account and exact consumed claim. No receipt here advances
 * the receiver or authorizes a retained PIT.
 */
export const terminalRegistrationSql = `
WITH changes AS MATERIALIZED (
  SELECT h.*,b.native_revision AS account_start,b.native_claim_revision AS claim_start,
    ((h.baseline_bootstrap,h.acknowledged_baseline)=(p.bootstrap,p.bootstrap)
      AND h.acknowledged_position>=h.relevant_position AND h.relevant_position<=b.source_position
      AND h.source_epoch=b.source_epoch AND source.owner_epoch=b.source_epoch AND NOT source.population_fenced
      AND (h.acknowledged_observation,h.acknowledged_execution,h.acknowledged_settlement)=
          (seal.acknowledged_observation,seal.acknowledged_execution,seal.acknowledged_settlement)
      AND h.acknowledged_native_enqueue=b.native_enqueue_revision
      AND h.native_enqueue_revision>h.acknowledged_native_enqueue
      AND h.acknowledged_native_revision=b.native_revision AND h.acknowledged_native_claim_revision=b.native_claim_revision
      AND (h.native_revision,h.native_claim_revision)=(a.revision,a.claim_revision)
      AND a.revision>=b.native_revision AND a.claim_revision>=b.native_claim_revision
      AND (a.revision>b.native_revision OR a.claim_revision>b.native_claim_revision)
      AND owner.epoch=b.source_epoch AND owner.write_state='active') AS eligible
  FROM (
    SELECT * FROM search.public_filter_coverage_home
    WHERE partition_no=0 AND registration=p.registration AND behind ORDER BY source_home LIMIT 33
  ) h
  LEFT JOIN search.public_filter_coverage_baseline b
    ON (b.partition_no,b.registration,b.bootstrap,b.source_home)=(0,p.registration,p.bootstrap,h.source_home)
  LEFT JOIN search.public_filter_coverage_home seal
    ON (seal.partition_no,seal.registration,seal.source_home)=(0,p.registration,0)
  LEFT JOIN semantic.public_filter_privacy_head source ON source.partition_no=h.source_home
  LEFT JOIN access.account_discovery_population a ON a.partition_no=h.source_home
  LEFT JOIN core.partition owner ON owner.partition_no=h.source_home
), accounts AS MATERIALIZED (
  SELECT h.source_home,a.route,a.account_id,a.handle,a.discovery_revision,a.discovery_registration_writes
  FROM changes h CROSS JOIN LATERAL (
    SELECT route,account_id,handle,discovery_revision,discovery_registration_writes
    FROM access.account
    WHERE (route >> 4)=h.source_home AND discovery_revision=h.native_revision
      AND discovery_registration_parent=h.account_start AND discovery_registration_parent IS NOT NULL
      AND state='active' AND NOT authn_fenced AND kind='actor'
    LIMIT 2
  ) a WHERE h.native_revision>h.account_start
), claims AS MATERIALIZED (
  SELECT h.source_home,c.account_id,c.normalized_handle,c.discovery_revision,c.discovery_registration_writes
  FROM changes h CROSS JOIN LATERAL (
    SELECT account_id,normalized_handle,discovery_revision,discovery_registration_writes
    FROM access.handle_claim
    WHERE (route >> 4)=h.source_home AND discovery_revision=h.native_claim_revision
      AND discovery_registration_parent=h.claim_start AND discovery_registration_parent IS NOT NULL
      AND state='active'
    LIMIT 2
  ) c WHERE h.native_claim_revision>h.claim_start
), visible AS MATERIALIZED (
  SELECT a.account_id,a.discovery_revision AS revision,c.discovery_revision AS claim_revision,d.position
  FROM accounts a JOIN claims c ON (a.account_id,a.handle)=(c.account_id,c.normalized_handle)
  JOIN access.account_discovery_claim_cursor k
    ON (k.route,k.account_id,k.claim_partition,k.revision)=(a.route,a.account_id,c.source_home,c.discovery_revision)
  JOIN search.discovery_copy d ON (d.route,d.source_id,d.kind,d.prefix,d.generation)=
    (a.route,a.account_id,'account',regexp_replace(i.target,'discovery-g[1-9][0-9]*$',''),o.physical_generation)
    AND d.revision=a.discovery_revision AND d.position>0 AND d.settled AND NOT d.deleted
)
SELECT jsonb_agg(jsonb_build_array(revision::text,claim_revision::text,position::text) ORDER BY account_id) AS proof
FROM visible
HAVING count(*) BETWEEN 1 AND 32
  AND NOT EXISTS (SELECT FROM core.subject_subscription_v1 s
    WHERE s.bootstrap=p.bootstrap AND search.shared_subject_job_v1(s.job))
  AND NOT EXISTS (
    SELECT FROM changes h
    LEFT JOIN accounts a ON a.source_home=h.source_home
    LEFT JOIN claims c ON c.source_home=h.source_home
    WHERE h.native_enqueue_revision-h.acknowledged_native_enqueue <>
      coalesce(a.discovery_registration_writes,0)::bigint+coalesce(c.discovery_registration_writes,0))
  AND count(*)=count(DISTINCT account_id)
  AND count(*)=(SELECT count(*) FROM changes WHERE native_revision>account_start)
  AND count(*)=(SELECT count(*) FROM changes WHERE native_claim_revision>claim_start)
  AND (SELECT count(*)<=32 AND bool_and(eligible IS TRUE) FROM changes)
`;
