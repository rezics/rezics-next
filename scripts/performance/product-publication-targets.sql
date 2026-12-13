-- Fetch a second registration to detect ambiguity. Refuse qualification during a publication fence.
(SELECT 'subject' AS lane,j.generation::float8 AS generation,j.job,j.physical_target AS "indexName",
   j.native_incarnation AS uuid,j.pass::text AS pass,NULL::uuid AS allocation
 FROM search.generation_publication j
 WHERE j.partition_no=0 AND j.family='subjects' AND j.phase='active' AND j.prefix=$1
   AND j.fence IS NULL AND j.consumer->>'physicalTarget'=j.physical_target
   AND j.consumer->>'incarnation'=j.native_incarnation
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
