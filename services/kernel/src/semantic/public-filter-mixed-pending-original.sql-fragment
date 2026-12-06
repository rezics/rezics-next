/* semantic.native-keyed:16:20 */
SELECT b.bootstrap::text,coalesce(seal.ack_after=4096,false) AS complete
FROM search.public_filter_coverage_home h
JOIN search.public_filter_coverage_preparation c ON
  (c.partition_no,c.registration,c.bootstrap)=(h.partition_no,h.registration,h.baseline_bootstrap)
  AND c.ack_protocol=0
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.baseline_bootstrap)
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
LEFT JOIN LATERAL (
  SELECT s.ack_after FROM semantic.public_filter_repair_step s
  WHERE (s.partition_no,s.bootstrap,s.execution)=(0,b.bootstrap,h.acknowledged_execution)
    AND s.verified_root IS NOT NULL AND s.verified_next IS NULL AND s.complete
) seal ON true
WHERE (h.partition_no,h.registration,h.source_home)=(0,$1,0)
  AND b.state='adopted' AND b.consumer=$2 AND b.read_definition=$3 AND b.coverage_publication IS NULL
  AND o.registration=h.registration AND o.consumer_bootstrap='0:'||b.bootstrap::text
  AND o.state='open' AND o.consumer_work IS NOT NULL
  AND (seal.ack_after IS DISTINCT FROM 4096 OR EXISTS (
    SELECT FROM search.discovery_generation g
    WHERE g.partition_no=0 AND g.prefix=regexp_replace($4,'discovery-g[1-9][0-9]*$','')
      AND g.prefix||'discovery-g'||g.generation::text=$4 AND g.index_uuid=$5
      AND g.state IN ('populating','replaying','reconciling','ready')
  ))
  -- Only compare homes whose original ACK was already adopted by Source.
  -- Homes awaiting their first ACK normally have a behind marker.
  AND NOT (
    $6::boolean AND coalesce(seal.ack_after,0)>0
    AND EXISTS (
      SELECT FROM search.public_filter_coverage_home changed
      WHERE (changed.partition_no,changed.registration)=(0,h.registration)
        AND changed.source_home<seal.ack_after AND changed.behind
        AND changed.baseline_bootstrap=b.bootstrap AND changed.acknowledged_baseline=b.bootstrap
        AND changed.acknowledged_observation=o.observation
        AND changed.acknowledged_execution=h.acknowledged_execution
        AND changed.native_enqueue_revision>changed.acknowledged_native_enqueue
    )
    AND EXISTS (
      SELECT FROM semantic.public_filter_read_definition d
      WHERE (d.partition_no,d.read_definition)=(0,b.read_definition)
        AND semantic.discovery_book_view_capture(d.capture)
    )
    AND NOT EXISTS (
      SELECT FROM search.discovery_book_view v
      JOIN search.discovery_generation g USING (partition_no,prefix,generation,index_uuid,incarnation)
      JOIN LATERAL (
        SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
      ) active_release ON (active_release.head,active_release.digest)=(v.release_head,v.release_digest)
      WHERE (v.partition_no,v.prefix,v.index_uuid,v.definition)=
        (0,regexp_replace($4,'discovery-g[1-9][0-9]*$',''),$5,b.read_definition)
        AND v.prefix||'discovery-g'||v.generation::text=$4
        AND g.state IN ('ready','active','retiring')
    )
  );
