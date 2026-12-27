-- Match the unique open build. A missing or expired observation cannot acquire a new lifetime.
SELECT queried,covered,prepared_rows
FROM search.public_filter_observation
WHERE (partition_no,registration,prepared_build,prepared_generation)=
      (:partition_no::integer,:registration::text,:build::text,1)
  AND state='open' AND expires_at>:now_ms::bigint
LIMIT 1;
