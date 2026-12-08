-- unbound: one Global partition primary-key probe and one temporal seek per requested group.
WITH instant AS MATERIALIZED (
  SELECT COALESCE(NULLIF(:at::text, '')::timestamptz, transaction_timestamp()) AS at
)
SELECT instant.at::text AS at, p.write_state AS "writeState", p.moved_to AS "movedTo",
       ARRAY(
         SELECT wanted.group_name
         FROM unnest(:groups::text[]) AS wanted(group_name)
         WHERE p.write_state <> 'moved'
           AND EXISTS (
             SELECT 1
             FROM access.exposure_opening opening
             WHERE opening.route = 0 AND opening."group" = wanted.group_name
               AND opening.valid @> instant.at
           )
       ) AS opened
FROM instant
LEFT JOIN core.partition p ON p.partition_no = :partition_no
LIMIT 1;
