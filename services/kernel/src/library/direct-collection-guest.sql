-- unbound: one routed Collection and derived home, plus one Global partition and its exact temporal opening.
-- Read the guest floor, admission and the same eight keys as direct-collection-cut.sql
-- at one snapshot. Keep a missing dependency distinct from a withdrawn Collection.
WITH instant AS MATERIALIZED (
  SELECT :at::text::timestamptz AS at, clock_timestamp() AS started
), observed AS MATERIALIZED (
  SELECT t.at, t.started, :route::integer AS route, :collection_id::uuid AS "collectionId",
         gp.write_state AS "globalState",
         CASE WHEN gp.write_state='moved' AND octet_length(gp.moved_to)<=:locator_bytes::integer
              THEN gp.moved_to END AS "movedTo",
         o.valid IS NOT NULL AS opened, upper(o.valid)::text AS "openUntil",
         c.collection_id IS NOT NULL AS present, p.write_state AS "homeState",
         COALESCE(c.state='active' AND c.visibility<>'private',false) AS eligible,
         c.visibility, c.curator_account_id AS curator, a.state AS "curatorState",
         c.member_count AS "memberCount",
         COALESCE(c.membership_kind='curated' AND c.builtin_kind IS NULL
           AND c.curator_account_id=:owner_id::uuid AND c.visibility=:visibility::text
           AND c.source_generation=:source_generation::text::bigint AND c.revision=:revision::integer
           AND c.collection_id::text || ':' || extract(epoch FROM c.created_at)::text=:incarnation::text
           AND p.epoch=:epoch::integer,false) AS matched,
         CASE WHEN p.write_state='active' AND p.moved_to IS NULL
           AND a.state='active' AND NOT a.authn_fenced
           AND g.state='complete' AND g.source_exhausted
           AND NOT s.detached AND s.identity=:identity::jsonb
           AND i.source=jsonb_build_object('kind','library','identity',s.identity)
           AND i.capture_id=s.capture_id AND i.revision=s.committed_revision
           AND i.state='ready' AND i.active=0
           AND NOT EXISTS (SELECT 1 FROM semantic.identity_scope_consumer_fence f
             WHERE (f.partition_no,f.source_key,f.scope_id)=(i.partition_no,i.source_key,i.scope_id))
           THEN h.generation::text END AS generation,
         COALESCE(g.serving_basis,g.basis) AS basis,
         s.capture_id::text AS "captureId", s.committed_revision::text AS "committedRevision"
  FROM instant t
  LEFT JOIN core.partition gp ON gp.partition_no=0
  LEFT JOIN access.exposure_opening o ON gp.write_state<>'moved' AND o.route=0
    AND o."group"='collections' AND o.valid @> t.at
  LEFT JOIN library.collection c ON (c.route,c.collection_id)=(:route::integer,:collection_id::uuid)
  LEFT JOIN core.partition p ON p.partition_no=(c.route >> 4)
  LEFT JOIN access.account a ON (a.route,a.account_id)=(c.route,c.curator_account_id)
  LEFT JOIN library.canonical_source_head h ON (h.route,h.collection_id)=(c.route,c.collection_id)
  LEFT JOIN library.canonical_source_generation g
    ON (g.route,g.collection_id,g.generation)=(h.route,h.collection_id,h.generation)
  LEFT JOIN library.canonical_source_scope s
    ON (s.route,s.collection_id,s.source_fence)=(c.route,c.collection_id,:source_fence::text)
  LEFT JOIN semantic.identity_scope_summary i
    ON (i.partition_no,i.source_key,i.scope_id)=(p.partition_no,:source_key::text,:scope_id::text)
)
SELECT at::text AS at, started::text AS "databaseAt", clock_timestamp()::text AS "checkedAt",
       route, "collectionId", "globalState", "movedTo", opened, "openUntil", present, "homeState",
       eligible, visibility, curator, "curatorState", "memberCount", matched, generation,
       basis, "captureId", "committedRevision"
FROM observed
LIMIT 1;
