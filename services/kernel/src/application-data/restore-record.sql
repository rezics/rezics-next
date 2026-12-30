-- A complete sync entry may span eight rows. Check every corresponding current tombstone
-- before advancing even one revision, then publish all pieces at fresh change numbers.
WITH candidates AS MATERIALIZED (
  SELECT r.value,r.bytes,l.row_id,l.revision,
    (l.row_id IS NOT NULL AND l.value IS NULL AND l.tombstone_id IS NOT DISTINCT FROM r.deletion_id
     AND l.revision::bigint=r.revision::bigint+1
     AND l.revision<2147483647) AS eligible,
    row_number() OVER (ORDER BY r.change_no) AS ordinal
  FROM application_data.record r
  LEFT JOIN application_data.record l ON l.route=r.route AND l.account_id=r.account_id AND l.app=r.app
    AND l.kind=r.kind AND l.record_id=r.record_id AND l.deletion_id IS NULL
  WHERE r.route=:route::integer AND r.account_id=:owner::uuid AND r.app=:app::text AND r.deletion_id=:episode::uuid
), required AS (
  SELECT count(*) AS n, sum(bytes) AS bytes, bool_and(eligible) AS eligible FROM candidates
), advanced AS (
  UPDATE application_data.namespace n SET change_no=n.change_no+r.n, used_bytes=n.used_bytes+r.bytes
  FROM required r
  WHERE n.route=:route::integer AND n.account_id=:owner::uuid AND n.app=:app::text AND r.n>0 AND r.eligible
    AND n.used_bytes+r.bytes<=8388608 AND n.change_no+r.n<=9007199254740991
  RETURNING n.change_no-r.n AS previous
)
UPDATE application_data.record l
SET revision=c.revision+1, value=c.value,tombstone_id=NULL,bytes=c.bytes,change_no=a.previous+c.ordinal
FROM candidates c CROSS JOIN advanced a
WHERE l.route=:route::integer AND l.account_id=:owner::uuid AND l.row_id=c.row_id;
