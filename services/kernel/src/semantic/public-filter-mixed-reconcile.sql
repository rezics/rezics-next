/* semantic.native-keyed:7:12 */
SELECT 1 FROM semantic.public_filter_mixed_coverage($1,$2,$3,NULL,$4) covered
WHERE NOT EXISTS (
  SELECT FROM semantic.public_filter_read_definition d
  WHERE (d.partition_no,d.read_definition)=(0,$3)
    AND semantic.discovery_book_view_capture(d.capture)
    AND NOT EXISTS (
      SELECT FROM search.discovery_book_view v
      JOIN search.discovery_generation g USING (partition_no,prefix,generation,index_uuid,incarnation)
      JOIN LATERAL (
        SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
      ) active_release ON (active_release.head,active_release.digest)=(v.release_head,v.release_digest)
      WHERE (v.partition_no,v.prefix,v.index_uuid,v.definition)=
        (0,regexp_replace($1,'discovery-g[1-9][0-9]*$',''),$2,d.read_definition)
        AND v.prefix||'discovery-g'||v.generation::text=$1
        AND g.state IN ('ready','active','retiring')
    )
    AND EXISTS (
      SELECT FROM semantic.public_filter_effective_homes(covered.registration,covered.bootstrap,NULL,1)
    )
);
