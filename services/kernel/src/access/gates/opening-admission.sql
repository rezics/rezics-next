-- unbound: Global admission at a single request time, one temporal seek per group.
SELECT NOT EXISTS (
  SELECT 1
  FROM unnest(:groups::text[]) AS wanted(group_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM access.exposure_opening opening
    WHERE opening.route = 0 AND opening."group" = wanted.group_name
      AND opening.valid @> :at::timestamptz
  )
) AS open;
