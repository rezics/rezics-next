SELECT topology.generation FROM core.partition_coverage topology
JOIN core.partition subject ON subject.partition_no=:subject::integer
JOIN core.partition owner ON owner.partition_no=:owner::integer
WHERE topology.singleton AND subject.node COLLATE "C"=owner.node COLLATE "C"
 AND subject.write_state='active' AND subject.moved_to IS NULL
 AND owner.write_state='active' AND owner.moved_to IS NULL
FOR SHARE OF topology;
