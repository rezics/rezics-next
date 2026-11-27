SELECT p.partition_no AS "partitionNo", p.node, p.write_state AS "writeState",
       p.moved_to AS "movedTo", p.epoch, p.position, r.revision::text
FROM core.partition p
LEFT JOIN semantic.title_input_home_revision r USING (partition_no)
WHERE p.partition_no = ANY($1::int[]);
