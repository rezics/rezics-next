-- migrate:up
CREATE FUNCTION search.subject_receiver_cuts_v1(original uuid, homes integer[])
RETURNS TABLE(home integer,birth bigint,registration text,cut jsonb) LANGUAGE sql STABLE AS $$
  WITH receiver AS MATERIALIZED (
    SELECT s.birth FROM core.subject_subscription_v1 s JOIN core.subject_retention_domain d ON d.singleton AND NOT d.fenced
      AND (d.registration_generation,d.restore_generation)=(s.registration_generation,s.restore_generation)
      AND d.store_identity=core.subject_retention_store_v1()
    JOIN core.publication_authority_epoch g ON (g.home_no,g.generation)=(0,s.registration_generation)
    JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton AND restore.restore_generation=s.restore_generation
    WHERE s.bootstrap=original
  )
  SELECT h.home,s.birth,p.registration,p.cuts->(h.home-p.first_home)
  FROM receiver s CROSS JOIN (SELECT DISTINCT unnest(homes) AS home) h CROSS JOIN LATERAL (
    SELECT p.first_home,p.end_home,p.bootstrap,p.registration,p.cuts FROM search.subject_receiver_page_v1 p
    WHERE p.birth=s.birth AND p.first_home<=h.home ORDER BY p.first_home DESC LIMIT 1
  ) p WHERE p.bootstrap=original AND h.home<p.end_home
$$;

CREATE OR REPLACE FUNCTION search.subject_receiver_cut_v1(original uuid, home integer)
RETURNS TABLE(birth bigint,registration text,cut jsonb) LANGUAGE sql STABLE ROWS 1 AS $$
  SELECT p.birth,p.registration,p.cut FROM search.subject_receiver_cuts_v1(original,ARRAY[home]) p
$$;

CREATE FUNCTION search.public_filter_original_homes(owner integer, reg text, original uuid, homes integer[])
RETURNS SETOF search.public_filter_coverage_baseline LANGUAGE sql STABLE AS $$
  SELECT b.* FROM search.public_filter_coverage_baseline b
    WHERE (b.partition_no,b.registration,b.bootstrap)=(owner,reg,original) AND b.source_home=ANY(homes)
    AND NOT EXISTS (SELECT FROM core.subject_subscription_v1 s JOIN search.generation_publication j
      ON (j.partition_no,j.job,j.subscription_protocol)=(0,s.job,1) WHERE s.bootstrap=original)
  UNION ALL
  SELECT 0,reg,original,p.home,(p.cut->>'epoch')::integer,(p.cut->>'privacy')::bigint,(p.cut->>'command')::bigint,
    (p.cut->>'enqueue')::bigint,NULL::bigint,NULL::bigint,p.cut->>'receipt',p.cut->>'predecessor',p.cut->>'root'
    FROM search.subject_receiver_cuts_v1(original,homes) p WHERE owner=0 AND p.registration=reg
$$;

CREATE OR REPLACE FUNCTION search.public_filter_original_home(owner integer, reg text, original uuid, home integer)
RETURNS SETOF search.public_filter_coverage_baseline LANGUAGE sql STABLE ROWS 1 AS $$
  SELECT * FROM search.public_filter_original_homes(owner,reg,original,ARRAY[home])
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.subject_receiver_cut_v1(original uuid, home integer)
RETURNS TABLE(birth bigint,registration text,cut jsonb) LANGUAGE sql STABLE ROWS 1 AS $$
  SELECT s.birth,p.registration,p.cuts->(home-p.first_home)
  FROM core.subject_subscription_v1 s JOIN core.subject_retention_domain d ON d.singleton AND NOT d.fenced
    AND (d.registration_generation,d.restore_generation)=(s.registration_generation,s.restore_generation)
    AND d.store_identity=core.subject_retention_store_v1()
  JOIN core.publication_authority_epoch g ON (g.home_no,g.generation)=(0,s.registration_generation)
  JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton AND restore.restore_generation=s.restore_generation
  CROSS JOIN LATERAL (SELECT p.* FROM search.subject_receiver_page_v1 p WHERE p.birth=s.birth AND p.first_home<=home
    ORDER BY p.first_home DESC LIMIT 1) p
  WHERE s.bootstrap=original AND p.bootstrap=original AND home<p.end_home
$$;

CREATE OR REPLACE FUNCTION search.public_filter_original_home(owner integer, reg text, original uuid, home integer)
RETURNS SETOF search.public_filter_coverage_baseline LANGUAGE sql STABLE ROWS 1 AS $$
  SELECT b.* FROM search.public_filter_coverage_baseline b
    WHERE (b.partition_no,b.registration,b.bootstrap,b.source_home)=(owner,reg,original,home)
    AND NOT EXISTS (SELECT FROM core.subject_subscription_v1 s JOIN search.generation_publication j
      ON (j.partition_no,j.job,j.subscription_protocol)=(0,s.job,1) WHERE s.bootstrap=original)
  UNION ALL
  SELECT 0,reg,original,home,(p.cut->>'epoch')::integer,(p.cut->>'privacy')::bigint,(p.cut->>'command')::bigint,
    (p.cut->>'enqueue')::bigint,NULL::bigint,NULL::bigint,p.cut->>'receipt',p.cut->>'predecessor',p.cut->>'root'
    FROM search.subject_receiver_cut_v1(original,home) p WHERE owner=0 AND p.registration=reg
$$;
DROP FUNCTION search.public_filter_original_homes(integer,text,uuid,integer[]);
DROP FUNCTION search.subject_receiver_cuts_v1(uuid,integer[]);
