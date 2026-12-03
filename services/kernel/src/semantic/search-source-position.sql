SELECT p.position::text AS position, p.write_state AS "writeState", p.moved_to AS "movedTo", p.epoch,
       (
         SELECT CASE WHEN requested.subject_id IS NOT NULL AND requested.route / 16 = p.partition_no THEN NOT EXISTS (
           SELECT FROM semantic.search_selected selected
           WHERE selected.route = requested.route AND selected.subject_id = requested.subject_id AND selected.active
             AND selected.route >= p.partition_no * 16 AND selected.route < (p.partition_no + 1) * 16
         ) ELSE false END
         FROM (SELECT (:singleton_routes::integer[])[1] AS route, (:singleton_ids::uuid[])[1] AS subject_id) requested
       ) AS no_active_statements
FROM core.partition p
WHERE p.partition_no = :partition_no::integer;
