-- The caller holds exclusive physical custody for these keys. Persist the entire accepted
-- page before its external bulk write, including intents whose previous acknowledgement was lost.
WITH input AS MATERIALIZED (
  SELECT i.*, :prefix::text AS prefix, :generation::bigint AS generation FROM jsonb_to_recordset(:copies::jsonb)
    AS i(ordinal integer,route integer,id uuid,kind text,version bigint,revision bigint,deleted boolean)
), classified AS MATERIALIZED (
  SELECT i.*, CASE
    WHEN i.revision > 0 AND c.revision > i.revision THEN 'rewound'
    WHEN c.deleted AND c.position=i.version AND NOT i.deleted THEN 'resurrection'
    WHEN c.position=i.version AND c.settled AND NOT :repair::boolean THEN 'replay'
    WHEN c.position > i.version THEN 'behind'
    ELSE 'write'
  END AS decision
  FROM input i LEFT JOIN LATERAL (
    SELECT position,revision,settled,deleted FROM search.discovery_copy
    WHERE (route,source_id,prefix,generation,kind)=(i.route,i.id,i.prefix,i.generation,i.kind)
    LIMIT 1
  ) c ON true
), intents AS (
  INSERT INTO search.discovery_copy AS c(route,source_id,prefix,generation,kind,position,revision,deleted,settled)
  SELECT route,id,prefix,generation,kind,version,revision,deleted,false
  FROM classified WHERE decision='write' AND NOT EXISTS (
    SELECT FROM classified WHERE decision IN ('rewound','resurrection') OR (:strict::boolean AND decision='behind')
  ) ORDER BY route,id,kind
  ON CONFLICT(route,source_id,prefix,generation,kind) DO UPDATE
    SET position=EXCLUDED.position,revision=GREATEST(c.revision,EXCLUDED.revision),deleted=EXCLUDED.deleted,settled=false
    WHERE (c.position,c.revision,c.deleted,c.settled) IS DISTINCT FROM
          (EXCLUDED.position,GREATEST(c.revision,EXCLUDED.revision),EXCLUDED.deleted,false)
)
SELECT ordinal,decision FROM classified ORDER BY ordinal;
