-- Namespace lock held. A cleared area can only return into an empty area. A Gamebook
-- edition can coexist with other editions but never replace a newer save for that edition.
WITH candidates AS MATERIALIZED (
  SELECT r.row_id,r.kind,r.bytes,
    CASE WHEN r.app='gamebook' AND r.kind='head' THEN
      length((:generation::integer)::text)-length(r.value#>>'{head,epoch}') ELSE 0 END AS growth,
    row_number() OVER (ORDER BY r.change_no) AS ordinal,
    NOT EXISTS (
      SELECT 1 FROM application_data.record l
      WHERE l.route=r.route AND l.account_id=r.account_id AND l.app=r.app
       AND l.kind=r.kind AND l.record_id=r.record_id AND l.deletion_id IS NULL
    ) AS available
  FROM application_data.record r
  WHERE r.route=:route::integer AND r.account_id=:owner::uuid AND r.app=:app::text AND r.deletion_id=:episode::uuid
), required AS (
  SELECT count(*) AS n,sum(bytes+growth) AS bytes,max(bytes+growth) AS largest,bool_and(available) AS available
  FROM candidates
), advanced AS (
  UPDATE application_data.namespace n SET generation=:generation::integer, change_no=n.change_no+r.n,
      record_count=n.record_count+r.n,used_bytes=n.used_bytes+r.bytes
  FROM required r
  WHERE n.route=:route::integer AND n.account_id=:owner::uuid AND n.app=:app::text AND n.generation=:generation::integer-1
    AND (n.record_count=0 OR n.app='gamebook') AND r.available AND r.n>0
    AND n.record_count+r.n<=4096 AND r.largest<=196608 AND n.used_bytes+r.bytes<=8388608
    AND n.change_no+r.n<=9007199254740991
  RETURNING n.change_no-r.n AS previous
)
UPDATE application_data.record r
SET deletion_id=NULL,change_no=a.previous+c.ordinal, bytes=r.bytes+c.growth,
    value=CASE WHEN r.app='gamebook' AND r.kind='head'
               THEN jsonb_set(r.value,'{head,epoch}',to_jsonb(:generation::integer))
               ELSE r.value END
FROM candidates c CROSS JOIN advanced a
WHERE r.route=:route::integer AND r.account_id=:owner::uuid AND r.row_id=c.row_id;
