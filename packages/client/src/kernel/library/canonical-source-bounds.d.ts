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
export declare const CANONICAL_SOURCE_SQL: Readonly<{
    scope: "SELECT identity,frontier,capture_id::text AS capture,committed_revision::text AS revision\n  FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND source_fence=$3";
    headGeneration: "SELECT g.generation::text,g.basis,g.source_exhausted,g.state,\n        g.query_capture_id::text,g.query_capture_revision::text\n      FROM library.canonical_source_head h JOIN library.canonical_source_generation g USING (route,collection_id,generation)\n      WHERE h.route=$1 AND h.collection_id=$2";
    predecessorScope: "SELECT identity,frontier,capture_id::text AS capture,committed_revision::text AS revision\n  FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND source_fence<>$3 ORDER BY source_fence LIMIT 1";
    head: "SELECT generation::text FROM library.canonical_source_head WHERE route=$1 AND collection_id=$2";
    generation: "SELECT query_capture_id::text,query_capture_revision::text,generation::text,basis,driver,after_subject::text,after_fact::text,source_exhausted,state,version::text\n  FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2 AND generation=$3";
    workingGeneration: "SELECT generation::text,basis,driver,after_subject::text,after_fact::text,source_exhausted,state,version::text\n  FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2 AND state='working' FOR UPDATE";
    generationLock: "SELECT generation::text,basis,driver,after_subject::text,after_fact::text,source_exhausted,state,version::text\n  FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2 AND generation=$3 FOR UPDATE";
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
