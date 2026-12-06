-- unbound: one Global partition primary-key probe and one temporal seek per requested group.
SELECT p.write_state AS "writeState", p.moved_to AS "movedTo",
       ARRAY(
         SELECT wanted.group_name
         FROM unnest(:groups::text[]) AS wanted(group_name)
         WHERE p.write_state <> 'moved'
           AND EXISTS (
             SELECT 1
             FROM access.exposure_opening opening
             WHERE opening.route = 0 AND opening."group" = wanted.group_name
               AND opening.valid @> :at::timestamptz
           )
       ) AS opened
FROM core.partition p
WHERE p.partition_no = :partition_no;
