WITH totals AS (
 SELECT category,sum(used_bytes) AS used,sum(physical_bytes) AS physical,sum(reserved_bytes) AS reserved,
        sum(charged_bytes) AS charged,sum(distribution_bytes) AS distribution,sum(archive_bytes) AS archive,
        sum(files) AS files,sum(reserved_files) AS held,sum(resources) AS resources
 FROM content.file_usage WHERE owner_kind=:kind::text AND owner_id=:owner::uuid GROUP BY category
), inventory AS (
 SELECT category,sum(resources) AS resources FROM content.file_inventory
 WHERE owner_kind=:kind AND owner_id=:owner GROUP BY category
)
SELECT jsonb_build_object('category',c.category,
  'usedBytes',COALESCE(u.used,0),'physicalBytes',COALESCE(u.physical,0),'reservedBytes',COALESCE(u.reserved,0),
  'chargedBytes',COALESCE(u.charged,0),'distributionBytes',COALESCE(u.distribution,0),'archiveBytes',COALESCE(u.archive,0),
  'files',COALESCE(u.files,0),'reservedFiles',COALESCE(u.held,0),
  'resources',CASE WHEN c.category IN ('post','book','game','model','package') THEN COALESCE(i.resources,0) ELSE COALESCE(u.resources,0) END,
  'mode',CASE WHEN :kind='account' THEN p.mode ELSE 'observe' END,
  'limitBytes',CASE WHEN :kind='account' THEN p.limit_bytes END,
  'limitFiles',CASE WHEN :kind='account' THEN p.limit_files END,
  'warning',:kind='account' AND p.mode<>'observe' AND COALESCE(
    COALESCE(u.charged+u.reserved,0)>=p.limit_bytes OR COALESCE(u.files+u.held,0)>=p.limit_files,false)) AS item
FROM unnest(:categories::text[]) WITH ORDINALITY AS c(category,n)
LEFT JOIN totals u USING(category)
LEFT JOIN inventory i USING(category)
CROSS JOIN LATERAL content.file_policy(:owner,c.category) p
ORDER BY c.n;
