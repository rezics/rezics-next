-- Fetch a second registration to detect ambiguity. Refuse qualification during a publication fence.
(SELECT 'subject' AS lane,j.generation::float8 AS generation,j.job,j.physical_target AS "indexName",
   i.index_uuid AS uuid,i.consumer,NULL::uuid AS allocation
 FROM search.generation_publication j JOIN search.index_incarnation i
   ON (i.partition_no,i.prefix,i.generation,i.index_name,i.index_uuid)=
      (0,j.prefix,j.generation,j.physical_target,j.native_incarnation)
 WHERE j.partition_no=0 AND j.family='subjects' AND j.phase='active' AND j.prefix=$1
   AND j.fence IS NULL AND i.state='live' AND i.population_complete
   AND NOT EXISTS (SELECT FROM search.identity_writer_gate g WHERE g.partition_no=0
     AND g.physical_target=j.physical_target AND g.publication_fence IS NOT NULL)
 LIMIT 2)
UNION ALL
(SELECT 'discovery',d.generation::float8,NULL,NULL,d.index_uuid,NULL,d.incarnation
 FROM search.discovery_generation d
 WHERE d.partition_no=0 AND d.prefix=$1 AND d.state='active'
   AND NOT EXISTS (SELECT FROM search.identity_writer_gate g WHERE g.partition_no=0
     AND g.physical_target=d.prefix||'discovery-g'||d.generation::text AND g.publication_fence IS NOT NULL)
 LIMIT 2);
