/** The candidate is only a physical reader. No consumer plan, Source cut or user decision is borrowed. */
export const reserveDiscoveryReader = `
WITH head AS MATERIALIZED (
  SELECT partition_no,observation,id FROM search.public_filter_pit
  WHERE reader_scope=$1 AND reader_until>$2 AND reader_until>0 AND state='owned'
    AND reader_scope IS NOT NULL
  ORDER BY reader_until DESC,observation LIMIT 1
), held AS MATERIALIZED (
  SELECT p.partition_no,p.observation,p.id,p.locator
  FROM head h JOIN search.public_filter_observation o USING(partition_no,observation)
  JOIN search.public_filter_pit p USING(partition_no,observation,id)
  WHERE p.partition_no=0 AND p.reader_scope=$1 AND p.state='owned'
    AND p.reader_until>$2 AND o.expires_at>$2 AND o.state='open'
  FOR SHARE OF o,p
), reserved AS (
  INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at)
  SELECT partition_no,observation,$3,$2 FROM held
  RETURNING partition_no,observation
)
SELECT observation,id,locator FROM reserved JOIN held USING(partition_no,observation)`;

/** Called inside the original retention transaction, after locking the new claim.
 * A late native response never revives a closed donor or creates a second opening.
 * The new claim stays on its original short deadline until the first window commits. */
export const enrollDiscoveryReader = `
WITH sponsor AS MATERIALIZED (
  SELECT 1 FROM search.public_filter_observation o
  JOIN search.public_filter_pit p USING(partition_no,observation)
  JOIN search.public_filter_reference f USING(partition_no,observation)
  WHERE (o.partition_no,o.observation,o.state)=(0,$6,'open')
    AND p.id=$2 AND p.locator=$3 AND p.reader_scope=$4 AND p.state='owned'
    AND f.token=$7 AND f.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
    AND p.reader_until>=f.expires_at AND o.expires_at>=f.expires_at
  FOR SHARE OF o,p,f
), enrolled AS (
  UPDATE search.public_filter_pit p SET reader_scope=$4,reader_until=$5
  FROM search.public_filter_observation o
  WHERE (p.partition_no,p.observation,p.id)=(0,$1,$2)
    AND p.locator=$3 AND p.state='owned' AND p.reader_scope IS NULL
    AND (o.partition_no,o.observation,o.state)=(0,$1,'open') AND o.expires_at=$5
    AND (($6::text IS NULL AND $7::uuid IS NULL) OR EXISTS (SELECT FROM sponsor))
  RETURNING p.partition_no,p.observation
)
UPDATE search.public_filter_pit_claim c SET member_until=$5
FROM enrolled e
WHERE (c.partition_no,c.bootstrap)=(e.partition_no,substring(e.observation from 3)::uuid)
  AND c.state='retained' AND c.member_until IS NULL
  AND c.deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
RETURNING c.bootstrap`;

/** Serialized per digest. The second statement gets a fresh snapshot after closing admission.
 * A sibling can keep custody only of exactly the same locator and allocation. */
export const lockDiscoveryReader = `
SELECT pg_advisory_xact_lock(hashtextextended('discovery-reader:' || $1::text,744))`;

export const stopDiscoveryReader = `
UPDATE search.public_filter_pit p SET reader_until=0
FROM search.public_filter_observation o
WHERE (p.partition_no,p.observation,p.id)=(0,$1,$2)
  AND (o.partition_no,o.observation,o.state)=(0,$1,'closing')
  AND p.locator=$3 AND p.reader_scope=$4 AND p.state='owned'
RETURNING p.id`;

export const transferDiscoveryReader = `
WITH sibling AS MATERIALIZED (
  SELECT locator,reader_scope FROM search.public_filter_pit
  WHERE partition_no=0 AND id=$2 AND observation<>$1 AND reader_scope IS NOT NULL AND state='owned'
  ORDER BY observation LIMIT 1 FOR SHARE
), moved AS (
  UPDATE search.public_filter_pit p SET state='transferred'
  FROM sibling s
  WHERE (p.partition_no,p.observation,p.id)=(0,$1,$2)
    AND p.locator=s.locator AND p.reader_scope=s.reader_scope AND p.reader_until=0 AND p.state='owned'
  RETURNING p.id
)
SELECT EXISTS (SELECT FROM sibling) AS sibling, EXISTS (SELECT FROM moved) AS moved`;
