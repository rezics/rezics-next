SELECT p.partition_no AS partition,p.position::text,p.write_state AS "writeState",
       p.moved_to AS "movedTo",coalesce(s.visible-s.erased_visible,0)::text AS visible,
       CASE WHEN :include_raw_absence::boolean THEN p.write_state='active' AND NOT EXISTS (
         SELECT 1 FROM semantic.subject raw
         WHERE raw.route>=p.partition_no*16 AND raw.route<(p.partition_no+1)*16
       ) END AS "rawEmpty"
FROM core.partition p LEFT JOIN semantic.partition_subjects s USING (partition_no)
WHERE p.partition_no = ANY(:partitions::integer[]);
