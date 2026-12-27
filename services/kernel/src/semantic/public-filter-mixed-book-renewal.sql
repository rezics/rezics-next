/* semantic.native-keyed:48:57 */
-- A replayed projection has lost one of its exact dependency heads. A fresh
-- enrollment may replace only the current named Book original. No input here
-- can revise a historical page, release a withdrawal or settle its checkpoint.
SELECT v.bootstrap <> :bootstrap::uuid AS superseded,
  v.bootstrap = :bootstrap::uuid AND EXISTS (
    SELECT FROM semantic.public_filter_mixed_coverage(
      :physical_target::text,:incarnation::text,:read_definition::uuid,:bootstrap::uuid,:consumer::text
    ) proof
    JOIN search.public_filter_coverage_home h
      ON (h.partition_no,h.registration,h.source_home)=(0,proof.registration,:source_home::integer)
      AND (h.baseline_bootstrap,h.acknowledged_baseline,h.acknowledged_observation,h.acknowledged_execution)=
          (proof.bootstrap,proof.bootstrap,:observation::text,:execution::text)
      AND h.source_epoch = :source_epoch::integer AND NOT h.behind
    JOIN core.partition owner ON owner.partition_no=h.source_home AND owner.epoch=h.source_epoch
      AND owner.write_state='active' AND owner.moved_to IS NULL
    JOIN semantic.public_filter_privacy_head head ON head.partition_no=h.source_home
      AND head.owner_epoch=h.source_epoch AND head.position > :source_position::bigint AND NOT head.population_fenced
    JOIN semantic.public_filter_privacy_log change ON
      (change.partition_no,change.owner_epoch,change.position)=(head.partition_no,head.owner_epoch,head.position)
      AND change.cause='selection' AND change.impacts->1 IS NULL AND change.impacts#>>'{0,kind}'='keys'
      AND change.impacts#>'{0,keys,1}' IS NULL AND change.impacts#>>'{0,keys,0,kind}'='property'
    WHERE (proof.registration,proof.definition,proof.bootstrap,proof.consumer)=
          (v.registration,v.definition,v.bootstrap,:consumer::text)
      AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
      AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
      AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_head WHERE population_fenced)
  ) AS renew
FROM search.discovery_book_view v
JOIN search.discovery_generation g USING (partition_no,prefix,generation,index_uuid,incarnation)
JOIN LATERAL (
  SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
) active_release ON (active_release.head,active_release.digest)=(v.release_head,v.release_digest)
WHERE (v.partition_no,v.prefix,v.index_uuid,v.definition,v.registration)=
  (0,regexp_replace(:physical_target::text,'discovery-g[1-9][0-9]*$',''),
   :incarnation::text,:read_definition::uuid,:registration::text)
  AND v.prefix||'discovery-g'||v.generation::text=:physical_target::text AND g.state='active'
LIMIT 1 FOR SHARE OF v,g;
