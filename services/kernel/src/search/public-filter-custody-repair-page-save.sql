-- A lost acknowledgement must never leave an existing-copy intent whose
-- original winner still needs to be reconstructed after an intervening write.
WITH input AS (SELECT :comparison::text AS evidence), page AS (
  INSERT INTO search.public_filter_repair_page
    (partition_no,observation,execution,ordinal,has_repairs,intent)
  VALUES (:partition_no::integer,:observation::text,:execution::text,:ordinal::integer,:has_repairs::boolean,:intent::text)
  ON CONFLICT DO NOTHING RETURNING partition_no,observation,execution,ordinal,intent
), compared AS (
  INSERT INTO search.public_filter_repair_effect (partition_no,observation,execution,page,item,receipt)
  SELECT partition_no,observation,execution,ordinal,0,evidence
  FROM page CROSS JOIN input WHERE evidence<>''
  RETURNING page
)
SELECT intent FROM page CROSS JOIN input WHERE evidence='' OR EXISTS(SELECT FROM compared) LIMIT 1;
