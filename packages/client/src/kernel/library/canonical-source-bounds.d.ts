/** Closed Library-owned plan for canonical Collection generation repair, publication and completed-pointer readback.
 * Declarations constrain dispatch; they never fund a ledger or mint native authority.
 */
import { type Bound } from '@rezics/bounds';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { LibrarySemanticObservationCapability } from './contract/semantic-observation.ts';
export { CANONICAL_SOURCE_RAW_KEY_LIMIT } from './canonical-source-limits.ts';
export declare function CANONICAL_SOURCE_AXES(): readonly ["candidateKeys", "nativeRows", "identityMetadataRows", "emptySeeks", "nativePoints", "witnessKeys", "statements", "bytes", "engineRequests"];
export declare const CANONICAL_SOURCE_ZONE_AGGREGATE = 256;
export declare const CANONICAL_SOURCE_GENERATION_CAPACITY = 2;
export declare const CANONICAL_SOURCE_SCOPE_CAPACITY = 2;
export declare function CANONICAL_SOURCE_ATTEMPTS(): number;
export declare const CANONICAL_SOURCE_IDENTITY_SWEEP_HOMES = 4096;
export declare const CANONICAL_SOURCE_IDENTITY_SWEEPS = 2;
export type CanonicalSourceSqlBound = Bound & Readonly<{
    engineRequests: 0;
}>;
export type CanonicalSourceStatement = Readonly<{
    name: string;
    sql: string;
    requestBytes: number;
    resultBytes: number;
    rows: number;
    raw: boolean;
    bound: CanonicalSourceSqlBound;
}>;
export type CanonicalSourceRawSplit = Readonly<{
    candidateKeys: number;
    aliasKeys: number;
    duplicateKeys: number;
    lookaheadKeys: number;
    internalDriverKeys: number;
}>;
export type CanonicalSourceRawKey = Readonly<{
    driver: string;
    storedSubjectId: string;
    factId: string;
}>;
export declare const foreignIdentityGenerationHoldSQL = "EXISTS (\n    SELECT 1 FROM library.identity_scope_plan p\n    JOIN semantic.identity_scope_summary s\n      ON (s.partition_no,s.source_key,s.scope_id)=\n         ((p.route >> 4),p.job_writer_fence->>'sourceKey',p.scope)\n      AND s.registration::text=p.job_writer_fence->>'registration'\n      AND s.source=jsonb_build_object('kind','library','identity',p.source_identity)\n      AND s.capture_id=p.capture_id AND s.state IN ('repair','ready') AND s.scan_complete\n    JOIN semantic.identity_scope_attempt a\n      ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)=\n         (s.partition_no,s.source_key,s.scope_id,s.registration,p.job_id,p.job_epoch)\n    JOIN semantic.identity_scope_completion c\n      ON (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)=\n         (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)\n      AND c.capture_id=p.capture_id AND c.attempt=a.attempt\n      AND c.library_pending_claim_digest=p.job_writer_fence->>'claim'\n    JOIN semantic.identity_epoch_native_commit n\n      ON (n.partition_no,n.transaction_id)=(c.partition_no,c.library_pending_claim_transaction_id)\n      AND n.xmin=COALESCE(c.library_pending_claim_xid,c.xmin) AND n.purpose='identity-scope-registration'\n    JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch\n      AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL\n    WHERE (p.route,p.collection_id,p.plan_key)=(g.route,g.collection_id,g.basis->>'identityPlan')\n      AND p.generation=g.generation AND p.state IN ('building','sealed')\n      AND ((a.state='active' AND s.state='repair' AND s.active>0 AND NOT c.complete)\n        OR (a.state='finished' AND c.complete AND p.state='sealed'\n          AND c.seal->'key'->'sourceIdentity'=p.source_identity\n          AND c.seal->'key'->'job'=jsonb_build_object('jobId',p.job_id::text,'epoch',p.job_epoch::text)\n          AND c.seal->'key'->>'scope'=p.scope AND c.seal->>'generation'=p.generation::text\n          AND c.seal->>'version'=p.version::text AND c.seal->'frontier'=p.frontier\n          AND c.seal->'receipt'->>'transactionId'=p.seal_transaction_id::text\n          AND EXISTS (SELECT 1 FROM semantic.identity_epoch_native_commit finished\n            WHERE (finished.partition_no,finished.transaction_id)=(a.partition_no,a.transaction_id)\n              AND finished.purpose='identity-scope-finish' AND finished.xmin=a.xmin AND finished.xmin=c.xmin\n              AND finished.epoch=own.epoch AND finished.position<=own.position\n          )))\n  )";
export declare const CANONICAL_SOURCE_SQL: Readonly<{
    scope: "SELECT identity,frontier,capture_id::text AS capture,committed_revision::text AS revision\n  FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND source_fence=$3";
    headGeneration: "SELECT g.generation::text,COALESCE(g.serving_basis,g.basis) AS basis,g.source_exhausted,g.state,\n        g.query_capture_id::text,g.query_capture_revision::text\n      FROM library.canonical_source_head h JOIN library.canonical_source_generation g USING (route,collection_id,generation)\n      WHERE h.route=$1 AND h.collection_id=$2";
    predecessorScope: "SELECT identity,frontier,capture_id::text AS capture,committed_revision::text AS revision\n  FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND source_fence<>$3 ORDER BY source_fence LIMIT 1";
    head: "SELECT generation::text FROM library.canonical_source_head WHERE route=$1 AND collection_id=$2";
    generation: "SELECT query_capture_id::text,query_capture_revision::text,generation::text,COALESCE(serving_basis,basis) AS basis,driver,after_subject::text,after_fact::text,source_exhausted,state,version::text\n  FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2 AND generation=$3";
    workingGeneration: "SELECT g.generation::text,g.basis,g.driver,g.after_subject::text,g.after_fact::text,g.source_exhausted,g.state,g.version::text,\n    CASE WHEN g.basis ? 'identityPlan' THEN EXISTS (\n    SELECT 1 FROM library.identity_scope_plan p\n    JOIN semantic.identity_scope_summary s\n      ON (s.partition_no,s.source_key,s.scope_id)=\n         ((p.route >> 4),p.job_writer_fence->>'sourceKey',p.scope)\n      AND s.registration::text=p.job_writer_fence->>'registration'\n      AND s.source=jsonb_build_object('kind','library','identity',p.source_identity)\n      AND s.capture_id=p.capture_id AND s.state IN ('repair','ready') AND s.scan_complete\n    JOIN semantic.identity_scope_attempt a\n      ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)=\n         (s.partition_no,s.source_key,s.scope_id,s.registration,p.job_id,p.job_epoch)\n    JOIN semantic.identity_scope_completion c\n      ON (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)=\n         (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)\n      AND c.capture_id=p.capture_id AND c.attempt=a.attempt\n      AND c.library_pending_claim_digest=p.job_writer_fence->>'claim'\n    JOIN semantic.identity_epoch_native_commit n\n      ON (n.partition_no,n.transaction_id)=(c.partition_no,c.library_pending_claim_transaction_id)\n      AND n.xmin=COALESCE(c.library_pending_claim_xid,c.xmin) AND n.purpose='identity-scope-registration'\n    JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch\n      AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL\n    WHERE (p.route,p.collection_id,p.plan_key)=(g.route,g.collection_id,g.basis->>'identityPlan')\n      AND p.generation=g.generation AND p.state IN ('building','sealed')\n      AND ((a.state='active' AND s.state='repair' AND s.active>0 AND NOT c.complete)\n        OR (a.state='finished' AND c.complete AND p.state='sealed'\n          AND c.seal->'key'->'sourceIdentity'=p.source_identity\n          AND c.seal->'key'->'job'=jsonb_build_object('jobId',p.job_id::text,'epoch',p.job_epoch::text)\n          AND c.seal->'key'->>'scope'=p.scope AND c.seal->>'generation'=p.generation::text\n          AND c.seal->>'version'=p.version::text AND c.seal->'frontier'=p.frontier\n          AND c.seal->'receipt'->>'transactionId'=p.seal_transaction_id::text\n          AND EXISTS (SELECT 1 FROM semantic.identity_epoch_native_commit finished\n            WHERE (finished.partition_no,finished.transaction_id)=(a.partition_no,a.transaction_id)\n              AND finished.purpose='identity-scope-finish' AND finished.xmin=a.xmin AND finished.xmin=c.xmin\n              AND finished.epoch=own.epoch AND finished.position<=own.position\n          )))\n  ) ELSE EXISTS (\n    SELECT 1 FROM library.identity_scope_plan p\n    JOIN semantic.identity_epoch_job j\n      ON (j.partition_no,j.job_id,j.epoch)=((p.route >> 4),p.job_id,p.job_epoch)\n    WHERE (p.route,p.collection_id,p.generation)=(g.route,g.collection_id,g.generation)\n      AND p.state IN ('building','sealed') AND j.state IN ('pending','cancelling')\n  ) END AS identity_held\n  FROM library.canonical_source_generation g WHERE g.route=$1 AND g.collection_id=$2 AND g.state='working' FOR UPDATE OF g";
    generationLock: "SELECT g.generation::text,g.basis,g.driver,g.after_subject::text,g.after_fact::text,g.source_exhausted,g.state,g.version::text,\n    CASE WHEN g.basis ? 'identityPlan' THEN EXISTS (\n    SELECT 1 FROM library.identity_scope_plan p\n    JOIN semantic.identity_scope_summary s\n      ON (s.partition_no,s.source_key,s.scope_id)=\n         ((p.route >> 4),p.job_writer_fence->>'sourceKey',p.scope)\n      AND s.registration::text=p.job_writer_fence->>'registration'\n      AND s.source=jsonb_build_object('kind','library','identity',p.source_identity)\n      AND s.capture_id=p.capture_id AND s.state IN ('repair','ready') AND s.scan_complete\n    JOIN semantic.identity_scope_attempt a\n      ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)=\n         (s.partition_no,s.source_key,s.scope_id,s.registration,p.job_id,p.job_epoch)\n    JOIN semantic.identity_scope_completion c\n      ON (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)=\n         (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)\n      AND c.capture_id=p.capture_id AND c.attempt=a.attempt\n      AND c.library_pending_claim_digest=p.job_writer_fence->>'claim'\n    JOIN semantic.identity_epoch_native_commit n\n      ON (n.partition_no,n.transaction_id)=(c.partition_no,c.library_pending_claim_transaction_id)\n      AND n.xmin=COALESCE(c.library_pending_claim_xid,c.xmin) AND n.purpose='identity-scope-registration'\n    JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch\n      AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL\n    WHERE (p.route,p.collection_id,p.plan_key)=(g.route,g.collection_id,g.basis->>'identityPlan')\n      AND p.generation=g.generation AND p.state IN ('building','sealed')\n      AND ((a.state='active' AND s.state='repair' AND s.active>0 AND NOT c.complete)\n        OR (a.state='finished' AND c.complete AND p.state='sealed'\n          AND c.seal->'key'->'sourceIdentity'=p.source_identity\n          AND c.seal->'key'->'job'=jsonb_build_object('jobId',p.job_id::text,'epoch',p.job_epoch::text)\n          AND c.seal->'key'->>'scope'=p.scope AND c.seal->>'generation'=p.generation::text\n          AND c.seal->>'version'=p.version::text AND c.seal->'frontier'=p.frontier\n          AND c.seal->'receipt'->>'transactionId'=p.seal_transaction_id::text\n          AND EXISTS (SELECT 1 FROM semantic.identity_epoch_native_commit finished\n            WHERE (finished.partition_no,finished.transaction_id)=(a.partition_no,a.transaction_id)\n              AND finished.purpose='identity-scope-finish' AND finished.xmin=a.xmin AND finished.xmin=c.xmin\n              AND finished.epoch=own.epoch AND finished.position<=own.position\n          )))\n  ) ELSE EXISTS (\n    SELECT 1 FROM library.identity_scope_plan p\n    JOIN semantic.identity_epoch_job j\n      ON (j.partition_no,j.job_id,j.epoch)=((p.route >> 4),p.job_id,p.job_epoch)\n    WHERE (p.route,p.collection_id,p.generation)=(g.route,g.collection_id,g.generation)\n      AND p.state IN ('building','sealed') AND j.state IN ('pending','cancelling')\n  ) END AS identity_held\n  FROM library.canonical_source_generation g WHERE g.route=$1 AND g.collection_id=$2 AND g.generation=$3 FOR UPDATE OF g";
    sourceLock: "WITH stored AS MATERIALIZED (SELECT source_generation::text AS generation FROM library.collection\n      WHERE route=$1 AND collection_id=$2 AND state='active' AND curator_account_id=$3\n        AND collection_id::text || ':' || extract(epoch FROM created_at)::text=$4 FOR UPDATE),\n    logical AS MATERIALIZED (SELECT generation::text FROM library.logical_everything_source\n      WHERE route=$1 AND collection_id=$2 AND account_id=$3 AND incarnation=$4 FOR UPDATE)\n    SELECT * FROM stored UNION ALL SELECT * FROM logical";
    factLock: "SELECT generation::text FROM library.fact_source_head WHERE route=$1 AND account_id=$2 FOR SHARE";
    abandon: "UPDATE library.canonical_source_generation SET state='abandoned' WHERE route=$1 AND collection_id=$2 AND generation=$3";
    retainedGenerations: "SELECT generation FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2 ORDER BY generation LIMIT 2";
    insertGeneration: "INSERT INTO library.canonical_source_generation(route,collection_id,generation,basis,driver,logical_owner_id) VALUES($1,$2,$3,$4::jsonb,$5,$6)";
    seek: "SELECT canonical_subject_id::text AS subject FROM library.canonical_source_reference\n     WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id>COALESCE($4::uuid,'00000000-0000-0000-0000-000000000000')\n     ORDER BY canonical_subject_id,stored_subject_id,driver,fact_id LIMIT 1";
    seekBoundary: "WITH first AS MATERIALIZED (\n    SELECT canonical_subject_id FROM library.canonical_source_reference\n    WHERE route=$1 AND collection_id=$2 AND generation=$3\n      AND canonical_subject_id>COALESCE($4::uuid,'00000000-0000-0000-0000-000000000000')\n    ORDER BY canonical_subject_id LIMIT 1\n  )\n  SELECT canonical_subject_id::text AS subject FROM first\n  UNION ALL\n  SELECT next.canonical_subject_id::text FROM first\n  CROSS JOIN LATERAL (\n    SELECT canonical_subject_id FROM library.canonical_source_reference\n    WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id>first.canonical_subject_id\n    ORDER BY canonical_subject_id LIMIT 1\n  ) next\n  ORDER BY subject";
    group: "SELECT stored_subject_id::text AS original,driver,fact_id::text AS fact FROM library.canonical_source_reference\n     WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id=$4\n       AND (stored_subject_id,driver,fact_id)>(COALESCE($5::uuid,'00000000-0000-0000-0000-000000000000'),COALESCE($6::smallint,-1),COALESCE($7::uuid,'00000000-0000-0000-0000-000000000000'))\n     ORDER BY stored_subject_id,driver,fact_id LIMIT $8";
    insertReference: "INSERT INTO library.canonical_source_reference(route,collection_id,generation,canonical_subject_id,stored_subject_id,driver,fact_id)\n        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING";
    updateFrontier: "UPDATE library.canonical_source_generation SET driver=$4,after_subject=$5,after_fact=$6,source_exhausted=$7,version=version+1\n      WHERE route=$1 AND collection_id=$2 AND generation=$3";
    completeGeneration: "UPDATE library.canonical_source_generation SET state='complete',query_capture_id=$4,query_capture_revision=$5 WHERE route=$1 AND collection_id=$2 AND generation=$3";
    foreignServingCut: "SELECT g.generation::text,p.plan_key,p.job_id::text,p.job_epoch::text,\n      p.job_transaction_id::text,p.scope_digest,p.seal_transaction_id::text\n    FROM library.canonical_source_generation g\n    JOIN library.identity_scope_plan p ON (p.route,p.collection_id,p.plan_key)=\n      (g.route,g.collection_id,g.basis->>'identityPlan') AND p.generation=g.generation\n    JOIN semantic.identity_scope_summary s ON (s.partition_no,s.source_key,s.scope_id)=\n      ((p.route >> 4),p.job_writer_fence->>'sourceKey',p.scope)\n    JOIN semantic.identity_scope_attempt a ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)=\n      (s.partition_no,s.source_key,s.scope_id,s.registration,p.job_id,p.job_epoch)\n    WHERE (g.route,g.collection_id,g.logical_owner_id)=($1,$2,$3) AND g.state='working'\n      AND g.source_exhausted AND g.driver='done' AND g.version=p.version\n      AND g.basis->>'labelReferenceEncoding'='native-assignment-v1'\n      AND p.account_id=g.logical_owner_id AND p.scope='collection-source' AND p.state='sealed'\n      AND p.source_identity=$4::jsonb AND p.capture_id=$5\n      AND s.state='ready' AND s.active=0 AND s.revision=$6\n      AND (a.revision=s.revision OR a.revision+1=s.revision)\n      AND EXISTS (\n    SELECT 1 FROM library.identity_scope_plan p\n    JOIN semantic.identity_scope_summary s\n      ON (s.partition_no,s.source_key,s.scope_id)=\n         ((p.route >> 4),p.job_writer_fence->>'sourceKey',p.scope)\n      AND s.registration::text=p.job_writer_fence->>'registration'\n      AND s.source=jsonb_build_object('kind','library','identity',p.source_identity)\n      AND s.capture_id=p.capture_id AND s.state IN ('repair','ready') AND s.scan_complete\n    JOIN semantic.identity_scope_attempt a\n      ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)=\n         (s.partition_no,s.source_key,s.scope_id,s.registration,p.job_id,p.job_epoch)\n    JOIN semantic.identity_scope_completion c\n      ON (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)=\n         (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)\n      AND c.capture_id=p.capture_id AND c.attempt=a.attempt\n      AND c.library_pending_claim_digest=p.job_writer_fence->>'claim'\n    JOIN semantic.identity_epoch_native_commit n\n      ON (n.partition_no,n.transaction_id)=(c.partition_no,c.library_pending_claim_transaction_id)\n      AND n.xmin=COALESCE(c.library_pending_claim_xid,c.xmin) AND n.purpose='identity-scope-registration'\n    JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch\n      AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL\n    WHERE (p.route,p.collection_id,p.plan_key)=(g.route,g.collection_id,g.basis->>'identityPlan')\n      AND p.generation=g.generation AND p.state IN ('building','sealed')\n      AND ((a.state='active' AND s.state='repair' AND s.active>0 AND NOT c.complete)\n        OR (a.state='finished' AND c.complete AND p.state='sealed'\n          AND c.seal->'key'->'sourceIdentity'=p.source_identity\n          AND c.seal->'key'->'job'=jsonb_build_object('jobId',p.job_id::text,'epoch',p.job_epoch::text)\n          AND c.seal->'key'->>'scope'=p.scope AND c.seal->>'generation'=p.generation::text\n          AND c.seal->>'version'=p.version::text AND c.seal->'frontier'=p.frontier\n          AND c.seal->'receipt'->>'transactionId'=p.seal_transaction_id::text\n          AND EXISTS (SELECT 1 FROM semantic.identity_epoch_native_commit finished\n            WHERE (finished.partition_no,finished.transaction_id)=(a.partition_no,a.transaction_id)\n              AND finished.purpose='identity-scope-finish' AND finished.xmin=a.xmin AND finished.xmin=c.xmin\n              AND finished.epoch=own.epoch AND finished.position<=own.position\n          )))\n  )";
    foreignServingPublishedJob: "-- Released exact job-home proof before Library may install the selected serving cut.\nSELECT 1\nFROM semantic.identity_epoch_job j\nJOIN semantic.identity_epoch_native_commit n\n  ON (n.partition_no,n.transaction_id)=(j.partition_no,j.recorded_transaction_id)\n  AND n.purpose='admission'\nJOIN core.partition p ON p.partition_no=j.partition_no AND p.write_state='active'\n  AND p.moved_to IS NULL AND p.epoch=n.epoch AND p.position>=n.position\nJOIN semantic.identity_epoch_control c ON c.partition_no=j.partition_no\nWHERE (j.partition_no,j.job_id,j.epoch,j.scope_digest,j.recorded_transaction_id)=($1,$2,$3,$4,$5)\n  AND j.state='published' AND c.published_epoch>=j.epoch AND c.pending_job IS DISTINCT FROM j.job_id;";
    foreignServingNativeSeal: "-- Immutable native commit provenance anchors this exact terminal raw frontier, generation and version.\nSELECT c.partition_no AS partition,c.epoch,c.position::text,c.transaction_id::text AS \"transactionId\"\nFROM library.identity_scope_seal s\nJOIN library.identity_scope_plan p USING(route,collection_id,plan_key)\nJOIN library.canonical_source_generation g ON (g.route,g.collection_id,g.generation)=(p.route,p.collection_id,p.generation)\n AND g.source_exhausted AND g.driver='done' AND g.version=p.version\n AND (g.state='working' OR (g.state='complete' AND g.serving_basis IS NOT NULL\n   AND g.query_capture_id=p.capture_id AND g.basis->>'identityPlan'=p.plan_key))\nJOIN semantic.identity_epoch_native_commit c\n ON c.partition_no=(s.route >> 4) AND c.transaction_id=s.transaction_id AND c.xmin=s.xmin\n AND c.purpose='library-private-follow-counts'\nJOIN core.partition o ON o.partition_no=c.partition_no AND o.epoch=c.epoch AND o.position>=c.position\n AND o.write_state='active' AND o.moved_to IS NULL\nWHERE s.route=$1 AND s.collection_id=$2 AND s.plan_key=$3 AND s.version=p.version\n AND s.transaction_id=p.seal_transaction_id AND p.state='sealed' AND p.driver='done' AND p.phase='raw'\n AND s.generation=p.generation AND s.frontier=p.frontier AND s.capture_frontier=p.capture_frontier\n AND ((((get_byte(uuid_send(p.job_id),10)*256)+get_byte(uuid_send(p.job_id),11)) >> 4)=(p.route >> 4) OR (\n   g.basis->>'identityPlan'=p.plan_key AND p.xmin=s.xmin\n   AND p.foreign_readback->>'state'='matched'\n   AND p.foreign_readback->'frontier'=p.frontier\n ))\n AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid\nFOR SHARE OF s,g,c,o;";
    completeForeignServingCut: "UPDATE library.canonical_source_generation\n    SET state='complete',query_capture_id=$4,query_capture_revision=$5,serving_basis=$6::jsonb\n    WHERE (route,collection_id,generation)=($1,$2,$3) AND state='working' AND serving_basis IS NULL\n      AND source_exhausted AND driver='done' AND basis->>'identityPlan'=$7 RETURNING generation";
    publishHead: "INSERT INTO library.canonical_source_head(route,collection_id,generation) VALUES($1,$2,$3)\n      ON CONFLICT(route,collection_id) DO UPDATE SET generation=EXCLUDED.generation";
    retainedScopes: "SELECT source_fence FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 ORDER BY source_fence LIMIT 2";
    retireEmptyLogicalScope: "WITH older AS MATERIALIZED (\n    SELECT s.source_fence,\n      CASE WHEN s.identity->>'generation' ~ '^(0|[1-9][0-9]{0,18})$'\n        THEN (s.identity->>'generation')::numeric END AS generation\n    FROM library.canonical_source_scope s\n    WHERE s.route=$1 AND s.collection_id=$2 AND s.source_fence=ANY($3::text[]) AND s.source_fence<>$4\n      AND s.logical_owner_id=$5 AND s.frontier IS NULL AND s.capture_id IS NULL AND s.committed_revision IS NULL\n      AND s.identity->>'incarnation'=s.collection_id::text || ':everything'\n      AND s.identity->>'ownerEpoch'=$7::integer::text AND s.identity->>'receivingEpoch'=$7::integer::text\n      AND s.identity->>'effectKey'='collection-source:' || s.source_fence\n    FOR UPDATE OF s\n  ), unused AS (\n    SELECT p.source_fence FROM older p\n    WHERE p.generation<$6::bigint\n      AND NOT EXISTS (SELECT 1 FROM library.native_source_capture c\n        WHERE c.route=$1 AND c.collection_id=$2 AND c.account_id=$5 AND c.incarnation=$2::uuid::text || ':everything'\n          AND c.generation=CASE WHEN p.generation<$6::bigint THEN p.generation::bigint END\n          AND c.scope='private_builtin' AND c.owner_epoch=$7 AND c.receiving_epoch=$7::integer::bigint\n          AND c.effect_key='collection-source:' || p.source_fence)\n    ORDER BY p.source_fence LIMIT 1\n  )\n  DELETE FROM library.canonical_source_scope s USING unused u\n  WHERE s.route=$1 AND s.collection_id=$2 AND s.source_fence=u.source_fence\n  RETURNING s.source_fence";
    insertScope: "INSERT INTO library.canonical_source_scope(route,collection_id,source_fence,identity,logical_owner_id) VALUES($1,$2,$3,$4::jsonb,$5) ON CONFLICT DO NOTHING";
    updateScopeFrontier: "UPDATE library.canonical_source_scope SET frontier=$4::jsonb\n        WHERE route=$1 AND collection_id=$2 AND source_fence=$3 AND frontier IS NOT DISTINCT FROM $5::jsonb RETURNING collection_id";
    restartScopeCapture: "WITH selected AS MATERIALIZED (\n    SELECT route,collection_id,source_fence FROM library.canonical_source_scope\n    WHERE route=$1 AND collection_id=$2 AND source_fence=$3 AND frontier=$4::jsonb\n      AND capture_id IS NULL AND committed_revision IS NULL FOR UPDATE\n  ), discarded AS (\n    DELETE FROM library.native_source_capture c USING selected s\n    WHERE c.route=s.route AND c.collection_id=s.collection_id AND c.capture_id=$5\n      AND c.effect_key='collection-source:' || s.source_fence AND NOT c.complete\n      AND NOT EXISTS (SELECT 1 FROM library.native_source_receipt r\n        WHERE r.route=c.route AND r.capture_id=c.capture_id)\n      AND NOT EXISTS (SELECT 1 FROM library.identity_scope_plan p\n        WHERE p.route=c.route AND p.capture_id=c.capture_id AND p.collection_id=c.collection_id)\n    RETURNING c.route,c.collection_id\n  )\n  UPDATE library.canonical_source_scope s SET frontier=NULL FROM discarded d\n  WHERE s.route=d.route AND s.collection_id=d.collection_id AND s.source_fence=$3\n  RETURNING s.collection_id";
}>;
export declare function CANONICAL_SOURCE_STATEMENTS(): Readonly<{
    scope: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    headGeneration: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    predecessorScope: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    head: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    generation: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    workingGeneration: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    generationLock: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    sourceLock: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    factLock: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    abandon: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    retainedGenerations: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    insertGeneration: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    seek: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    seekBoundary: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    insertReference: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    updateFrontier: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    completeGeneration: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    foreignServingCut: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    foreignServingPublishedJob: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    foreignServingNativeSeal: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    completeForeignServingCut: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    publishHead: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    retainedScopes: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    retireEmptyLogicalScope: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    insertScope: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    updateScopeFrontier: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
    restartScopeCapture: Readonly<{
        name: string;
        sql: string;
        requestBytes: number;
        resultBytes: number;
        rows: number;
        raw: boolean;
        bound: CanonicalSourceSqlBound;
    }>;
}>;
export declare function canonicalSourceGroupStatement(limit: number): CanonicalSourceStatement;
export declare function canonicalSourceMappingBound(originalCount: number, observations?: LibrarySemanticObservationCapability): CanonicalSourceSqlBound;
export declare function canonicalSourceOwnerFactBound(limit: number): CanonicalSourceSqlBound;
export declare function canonicalSourceRawWindowBound(limit: number): CanonicalSourceSqlBound;
export declare function CANONICAL_SOURCE_RECEIVING_COST(): Readonly<{
    metadata: CanonicalSourceSqlBound;
    sourceScope: CanonicalSourceSqlBound;
    sourceHead: CanonicalSourceSqlBound;
    sourceGeneration: CanonicalSourceSqlBound;
    seek: CanonicalSourceSqlBound;
    group(limit: number): CanonicalSourceSqlBound;
    state: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
}>;
export declare function CANONICAL_SOURCE_TERMS(observations?: LibrarySemanticObservationCapability): Readonly<{
    observation: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    begin: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    rawWindow: CanonicalSourceSqlBound;
    mapping: CanonicalSourceSqlBound;
    repairWrite: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    publish: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    readback: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    seek: CanonicalSourceSqlBound;
    group: CanonicalSourceSqlBound;
    executionEnvelope: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
}>;
export declare function CANONICAL_SOURCE_REPAIR_STEP(observations?: LibrarySemanticObservationCapability): Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
export declare function CANONICAL_SOURCE_PUBLICATION_STEP(): Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
export declare function CANONICAL_SOURCE_IDENTITY_PUBLICATION_STEP(): Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
export declare function CANONICAL_SOURCE_COMPLETED_READBACK(): Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
export declare function CANONICAL_SOURCE_DECLARATION(observations?: LibrarySemanticObservationCapability): Readonly<{
    status: 'complete';
    axes: readonly ["candidateKeys", "nativeRows", "identityMetadataRows", "emptySeeks", "nativePoints", "witnessKeys", "statements", "bytes", "engineRequests"];
    limits: Readonly<{
        rawKeys: 100;
        zoneAggregate: 256;
        generations: 2;
        scopes: 2;
        attempts: number;
        identitySweepHomes: 4096;
        identitySweeps: 2;
    }>;
    statements: Readonly<{
        scope: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        headGeneration: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        predecessorScope: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        head: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        generation: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        workingGeneration: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        generationLock: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        sourceLock: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        factLock: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        abandon: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        retainedGenerations: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        insertGeneration: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        seek: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        seekBoundary: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        insertReference: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        updateFrontier: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        completeGeneration: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        foreignServingCut: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        foreignServingPublishedJob: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        foreignServingNativeSeal: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        completeForeignServingCut: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        publishHead: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        retainedScopes: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        retireEmptyLogicalScope: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        insertScope: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        updateScopeFrontier: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
        restartScopeCapture: Readonly<{
            name: string;
            sql: string;
            requestBytes: number;
            resultBytes: number;
            rows: number;
            raw: boolean;
            bound: CanonicalSourceSqlBound;
        }>;
    }>;
    terms: Readonly<{
        observation: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
        begin: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
        rawWindow: CanonicalSourceSqlBound;
        mapping: CanonicalSourceSqlBound;
        repairWrite: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
        publish: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
        readback: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
        seek: CanonicalSourceSqlBound;
        group: CanonicalSourceSqlBound;
        executionEnvelope: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    }>;
    repair: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    publication: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    identityPublication: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    readback: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    receiving: Readonly<{
        metadata: CanonicalSourceSqlBound;
        sourceScope: CanonicalSourceSqlBound;
        sourceHead: CanonicalSourceSqlBound;
        sourceGeneration: CanonicalSourceSqlBound;
        seek: CanonicalSourceSqlBound;
        group(limit: number): CanonicalSourceSqlBound;
        state: Readonly<Record<"bytes" | "candidateKeys" | "emptySeeks" | "engineRequests" | "identityMetadataRows" | "nativePoints" | "nativeRows" | "statements" | "witnessKeys", number>>;
    }>;
}>;
/** Adapter edge for the existing eight-axis native observer. Canonical SQL declares zero engine requests. */
export declare function canonicalSourceWorkDimensions(bound: Bound): WorkDimensions;
export declare function canonicalSourceCallAllowance(bound?: Bound): Readonly<{
    rawKeys: number;
    nativeRows: number;
    nativePoints: number;
    emptySeeks: number;
    statements: number;
    bytes: number;
    identityMetadataRows: number;
}>;
export declare function assertCanonicalSourceStatement(statement: CanonicalSourceStatement, values: readonly unknown[]): CanonicalSourceSqlBound;
export declare function canonicalSourceRawSplit(keys: readonly CanonicalSourceRawKey[], canonicalSubjectId?: string | null): CanonicalSourceRawSplit;
export declare function canonicalSourceRawTotal(split: CanonicalSourceRawSplit): number;
