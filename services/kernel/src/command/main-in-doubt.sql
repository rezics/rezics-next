-- unbound: pg_prepared_xacts is bounded by the validated cluster slot cap.
-- Capture a finite high key on the first seek. A large clock step backwards
-- must not hide a preparation forever. In isolation time plays no role.
WITH candidates AS MATERIALIZED (
  SELECT gid, owner = current_user AS owned
  FROM pg_prepared_xacts
  WHERE database = current_database() AND gid LIKE 'rzmain1:%' AND gid > :after_gid::text
    AND (:through_gid::text = '' OR gid <= :through_gid)
    AND (:grace_ms::integer = 0
      OR prepared <= statement_timestamp() - :grace_ms::integer * interval '1 millisecond'
      OR prepared > statement_timestamp() + interval '5 seconds')
)
SELECT gid, owned, max(gid) OVER () AS last FROM candidates
ORDER BY gid LIMIT 1;
