-- Move only the exact observed publication. A reset replaces the epoch,
-- immediately withdrawing all older readers and registrations in one point.
WITH installed AS (
  INSERT INTO library.collection_title_publication (singleton,epoch,version,lineage,stamp)
  SELECT true,:epoch::uuid,1,:lineage::text,:stamp::text::bigint
  WHERE :prior::nullable(uuid) IS NULL
  ON CONFLICT (singleton) DO NOTHING
  RETURNING epoch
), advanced AS (
  UPDATE library.collection_title_publication
  SET epoch=:epoch::uuid, version=version+1, lineage=:lineage::text, stamp=:stamp::text::bigint,
      pending_subject=:subject::nullable(uuid), pending_stamp=:mark::nullable(text)::bigint,
      pending_through=:through::nullable(text)::bigint, resume_build=:resume::nullable(uuid)
  WHERE singleton AND epoch=:prior::nullable(uuid) AND version=:version::nullable(text)::bigint
  RETURNING epoch
), moved AS (
  SELECT epoch FROM installed UNION ALL SELECT epoch FROM advanced
), targets AS MATERIALIZED (
  SELECT i.subject,i.build,i.mark::bigint AS mark
  FROM moved CROSS JOIN unnest(:subjects::uuid[], :builds::uuid[], :marks::text[]) i(subject,build,mark)
), awake AS (
  -- Serialize with scan settlement and retirement on these exact builds.
  -- Leave a current scan/repair ticket intact, including its lease and version.
  UPDATE library.collection_title_index h
  SET state=CASE WHEN h.state='ready' THEN 'repair' ELSE h.state END,
      due_at=CASE WHEN h.state='ready' THEN clock_timestamp() ELSE h.due_at END,
      version=h.version+(h.state='ready')::integer
  FROM (SELECT DISTINCT build FROM targets) t
  WHERE cardinality(:builds::uuid[])>0 AND h.build=t.build AND h.publication=:epoch::uuid AND h.state<>'drain'
  RETURNING h.build
), marked AS (
  UPDATE library.collection_title_interest i SET dirty=greatest(i.dirty,t.mark)
  FROM targets t JOIN awake a USING(build)
  WHERE cardinality(:builds::uuid[])>0 AND (i.subject,i.build)=(t.subject,t.build)
  RETURNING true
)
SELECT EXISTS(SELECT 1 FROM moved) AS moved, (SELECT count(*)::integer FROM marked) AS marked LIMIT 1;
