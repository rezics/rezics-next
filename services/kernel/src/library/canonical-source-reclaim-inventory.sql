-- Two slots per family. A third key is a refusal sentinel, never capacity.
-- The plan prefix is bounded by its unique generation and its parent FK.
WITH controls AS MATERIALIZED (
  SELECT identity_writer_guard
  FROM library.native_source_fence
  WHERE :retain_native::boolean
    AND (route,kind,owner_id) IN ((:route::integer,'collection',:collection_id::uuid),
                                  (:account_route::integer,'account',:account_id::uuid))
  ORDER BY route,kind,owner_id FOR SHARE
), scopes AS MATERIALIZED (
  SELECT source_fence, identity, frontier, frontier->>'captureId' AS anchor, capture_id, committed_revision
  FROM library.canonical_source_scope
  WHERE route=:route AND collection_id=:collection_id AND NOT detached
  ORDER BY source_fence LIMIT 3 FOR UPDATE
), generations AS MATERIALIZED (
  SELECT generation, basis, version, logical_owner_id, query_capture_id, serving_basis
  FROM library.canonical_source_generation
  WHERE route=:route AND collection_id=:collection_id
  ORDER BY generation LIMIT 3 FOR UPDATE
), plans AS MATERIALIZED (
  SELECT generation, old_head, capture_id, source_identity FROM library.identity_scope_plan
  WHERE route=:route AND collection_id=:collection_id
  ORDER BY generation LIMIT 3 FOR SHARE
), head AS MATERIALIZED (
  SELECT generation FROM library.canonical_source_head
  WHERE route=:route AND collection_id=:collection_id FOR UPDATE
), registration AS MATERIALIZED (
  SELECT source->'identity' AS identity, capture_id, frontier->>'captureId' AS anchor, revision, state, active, scan_complete
  FROM semantic.identity_scope_summary
  WHERE partition_no=(:route >> 4) AND source_key=:source::text AND scope_id='collection-source'
  FOR SHARE
)
SELECT s.source_fence AS fence, s.identity, s.frontier, s.anchor,
       s.capture_id::text AS capture, s.committed_revision::text AS revision,
       g.generation::text AS generation, g.version::text AS version,
       g.basis->'identity'->>'digest' AS digest,
       EXISTS(SELECT 1 FROM head WHERE generation=g.generation) AS selected,
       -- Registration opens its own capture. The Library frontier is updated
       -- only after enrollment, so during a replacement the two IDs can differ.
       EXISTS(SELECT 1 FROM registration r JOIN scopes successor ON successor.identity=r.identity
              JOIN library.native_source_capture native
                ON native.route=:route AND native.capture_id=r.capture_id
               AND native.collection_id=:collection_id AND native.scope='curated'
               AND native.incarnation=:incarnation::text
               AND native.account_id::text=r.identity->>'accountId'
               AND native.owner_epoch::text=r.identity->>'ownerEpoch'
               AND native.receiving_epoch::text=r.identity->>'receivingEpoch'
               AND native.generation::text=r.identity->>'generation'
               AND native.effect_key='collection-source:' || successor.source_fence
              WHERE r.state NOT IN ('retiring','retired') AND successor.anchor IS NOT NULL
                AND COALESCE(r.anchor,successor.anchor)=r.capture_id::text
                AND native.generation > (s.identity->>'generation')::bigint) AS replaced,
       EXISTS(SELECT 1 FROM registration r WHERE r.state<>'retired'
              AND (r.identity=s.identity OR r.capture_id::text=s.anchor))
         OR EXISTS (SELECT 1 FROM library.native_source_hold h
                    WHERE h.route=:route AND h.capture_id=s.anchor::uuid AND NOT h.released) AS retained,
       EXISTS(SELECT 1 FROM registration r WHERE r.state='ready' AND r.active=0 AND r.scan_complete
              AND r.identity=s.identity AND r.capture_id=s.capture_id AND r.revision=s.committed_revision) AS current
FROM scopes s LEFT JOIN generations g ON g.basis->>'sourceFence'=s.source_fence
WHERE (SELECT count(*) FROM scopes)<=2 AND (SELECT count(*) FROM generations)<=2
  AND (SELECT count(*) FROM plans)<=2
  AND CASE WHEN :need_scope::boolean THEN (SELECT count(*) FROM scopes)=2
           ELSE (SELECT count(*) FROM generations)=2 END
  -- Public turnover never consumes a retirement permit. Verify the exact
  -- anchor without interpreting a missing capture or receipt as release.
  AND NOT EXISTS (SELECT 1 FROM controls WHERE identity_writer_guard IS NOT NULL)
  -- A private unlink may have committed just before first publication,
  -- leaving a fully cleared scope and ordinary references still to drain.
  AND (NOT :retain_native OR (s.frontier IS NULL AND s.capture_id IS NULL AND s.committed_revision IS NULL) OR (
    (SELECT count(*) FROM controls)=2 AND EXISTS (
      SELECT 1 FROM library.native_source_capture n
      JOIN core.partition p ON p.partition_no=(n.route >> 4) AND p.epoch=n.owner_epoch
      LEFT JOIN library.native_source_receipt r ON (r.route,r.capture_id)=(n.route,n.capture_id)
      WHERE n.route=:route AND n.capture_id=s.anchor::uuid
        AND n.collection_id=:collection_id AND n.account_id=:account_id AND n.scope='curated'
        AND n.incarnation=:incarnation AND n.generation::text=s.identity->>'generation'
        AND n.receiving_epoch=p.epoch AND n.effect_key='collection-source:' || s.source_fence
        AND p.write_state='active' AND p.moved_to IS NULL
        AND ((NOT n.complete AND r.capture_id IS NULL AND s.capture_id IS NULL AND g.generation IS NULL)
          OR (n.complete AND r.owner_epoch=p.epoch AND r.position<=p.position AND r.xmin=n.xmin
            AND r.native_xid IS DISTINCT FROM pg_current_xact_id_if_assigned()))
      FOR SHARE OF n
    )
  ))
  AND NOT EXISTS (SELECT 1 FROM semantic.identity_scope_consumer_fence
    WHERE partition_no=(:route >> 4) AND source_key=:source AND scope_id='collection-source')
  AND NOT EXISTS (SELECT 1 FROM plans p WHERE p.source_identity=s.identity
    OR p.capture_id::text=s.anchor OR EXISTS (
      SELECT 1 FROM generations pinned WHERE pinned.basis->>'sourceFence'=s.source_fence
        AND pinned.generation IN (p.generation,p.old_head)))
  AND NOT EXISTS (SELECT 1 FROM generations sibling
    WHERE sibling.basis->>'sourceFence'=s.source_fence AND (
      sibling.logical_owner_id IS NOT NULL OR sibling.query_capture_id IS NOT NULL OR sibling.serving_basis IS NOT NULL
      OR sibling.basis->'authority'->>'kind' IS DISTINCT FROM 'curated'
      OR sibling.basis->>'incarnation' IS DISTINCT FROM :incarnation::text
      OR sibling.basis ? 'identityPlan'
      OR EXISTS (SELECT 1 FROM library.identity_scope_label_absence a
        WHERE (a.route,a.collection_id,a.generation)=(:route,:collection_id,sibling.generation))
    ))
ORDER BY s.source_fence, g.generation;
