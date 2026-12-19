import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    properties: string[];
    route: number;
    subject_id: string;
    page_limit: number;
    prove_native: boolean;
};
export type Row = {
    property: string;
    slot: string;
    statement: string;
    target: string | null;
    external: string | null;
    value: "value" | "somevalue" | "novalue";
    order_key: string;
    native_fact: {
        kind: "label" | "description" | "alias" | "statement";
        language: string | null;
        property: string;
        statement_id: string;
        operation: "assert" | "retract" | "expand";
        body: Json;
        fact_release: string | null;
        fact_revision: number | null;
    } | null;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "-- Global links have no overriding layer. Seek each declared relation independently\n-- so a large property cannot consume another property's preview or sentinel.\nSELECT wanted.property, payload.slot_id::text AS slot, page.statement_id::text AS statement,\n       NULLIF(page.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,\n       payload.external, payload.value, page.order_key, native.fact AS native_fact\nFROM unnest($1::text[]) AS wanted(property)\nCROSS JOIN LATERAL (\n  SELECT links.route, links.subject_id, links.statement_id, links.target_subject_id, links.order_key\n  FROM semantic.outbound_link AS links\n  WHERE links.route = $2::integer AND links.subject_id = $3::uuid\n    AND links.present AND links.relation\n    AND links.context_id = '00000000-0000-8000-8000-000000000000'::uuid\n    AND links.property = wanted.property AND links.filter_value = '00000000-0000-0000-0000-000000000000'::uuid\n    AND (links.order_key, links.target_subject_id, links.statement_id) >\n        ('' COLLATE \"C\", '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid)\n  ORDER BY links.order_key, links.target_subject_id, links.statement_id\n  LIMIT $4::integer\n) AS page\n-- The live-key index also carries relation. Read payloads after applying the per-property limit.\nJOIN semantic.outbound_link AS payload\n  ON payload.route = page.route AND payload.subject_id = page.subject_id\n AND payload.context_id = '00000000-0000-8000-8000-000000000000'::uuid\n AND payload.property = wanted.property AND payload.filter_value = '00000000-0000-0000-0000-000000000000'::uuid\n -- An exact range keeps all three cursor fields on the primary key, including after an order change.\n AND (payload.order_key, payload.target_subject_id, payload.statement_id) BETWEEN\n     (page.order_key, page.target_subject_id, page.statement_id) AND\n     (page.order_key, page.target_subject_id, page.statement_id)\n-- Only an exact compact assertion with one native recording revision and no\n-- proposal can supply its own provenance. The public reader composes its\n-- candidate disclosure check against the same snapshot.\nLEFT JOIN LATERAL (\n  SELECT jsonb_build_object('kind', f.kind, 'language', f.language, 'property', f.property,\n    'statement_id', f.statement_id, 'operation', f.operation, 'body', f.body,\n    'fact_release', revision.release, 'fact_revision', revision.revision) AS fact\n  FROM LATERAL (\n    SELECT h.operation FROM semantic.fact h\n    WHERE (h.route,h.subject_id,h.slot_id)=(page.route,page.subject_id,payload.slot_id)\n    ORDER BY h.log_seq DESC LIMIT 1\n  ) head\n  CROSS JOIN LATERAL (\n    SELECT s.kind,s.language,s.property,s.statement_id,s.operation,s.body,s.recorded_transaction_id,s.relation\n    FROM semantic.fact s\n    WHERE (s.route,s.subject_id,s.slot_id,s.statement_id)=\n          (page.route,page.subject_id,payload.slot_id,page.statement_id)\n      AND s.statement_id IS NOT NULL AND s.kind='statement'\n    ORDER BY s.log_seq DESC LIMIT 1\n  ) f\n  CROSS JOIN LATERAL (\n    SELECT min(r.revision) AS revision,min(r.release) AS release\n    FROM (\n      SELECT revision,release,source FROM semantic.revision\n      WHERE (route,subject_id,recorded_transaction_id)=(page.route,page.subject_id,f.recorded_transaction_id)\n      LIMIT 2\n    ) r\n    HAVING count(*)=1 AND bool_and(r.source IS NULL OR r.source='null'::jsonb)\n  ) revision\n  WHERE $5::boolean AND head.operation<>'expand' AND f.operation='assert'\n    AND f.property=wanted.property AND f.relation AND octet_length(f.body::text)<=8192\n    AND EXISTS (SELECT FROM semantic.subject s\n      WHERE (s.route,s.subject_id)=(page.route,page.subject_id) AND s.visibility='visible')\n    AND NOT EXISTS (SELECT FROM semantic.candidate c\n      WHERE (c.route,c.subject_id,c.candidate_id)=(page.route,page.subject_id,page.statement_id))\n) native ON true\nORDER BY wanted.property, page.order_key, page.target_subject_id, page.statement_id;";
export declare const raw: "-- Global links have no overriding layer. Seek each declared relation independently\n-- so a large property cannot consume another property's preview or sentinel.\nSELECT wanted.property, payload.slot_id::text AS slot, page.statement_id::text AS statement,\n       NULLIF(page.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,\n       payload.external, payload.value, page.order_key, native.fact AS native_fact\nFROM unnest(:properties::text[]) AS wanted(property)\nCROSS JOIN LATERAL (\n  SELECT links.route, links.subject_id, links.statement_id, links.target_subject_id, links.order_key\n  FROM semantic.outbound_link AS links\n  WHERE links.route = :route::integer AND links.subject_id = :subject_id::uuid\n    AND links.present AND links.relation\n    AND links.context_id = '00000000-0000-8000-8000-000000000000'::uuid\n    AND links.property = wanted.property AND links.filter_value = '00000000-0000-0000-0000-000000000000'::uuid\n    AND (links.order_key, links.target_subject_id, links.statement_id) >\n        ('' COLLATE \"C\", '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid)\n  ORDER BY links.order_key, links.target_subject_id, links.statement_id\n  LIMIT :page_limit::integer\n) AS page\n-- The live-key index also carries relation. Read payloads after applying the per-property limit.\nJOIN semantic.outbound_link AS payload\n  ON payload.route = page.route AND payload.subject_id = page.subject_id\n AND payload.context_id = '00000000-0000-8000-8000-000000000000'::uuid\n AND payload.property = wanted.property AND payload.filter_value = '00000000-0000-0000-0000-000000000000'::uuid\n -- An exact range keeps all three cursor fields on the primary key, including after an order change.\n AND (payload.order_key, payload.target_subject_id, payload.statement_id) BETWEEN\n     (page.order_key, page.target_subject_id, page.statement_id) AND\n     (page.order_key, page.target_subject_id, page.statement_id)\n-- Only an exact compact assertion with one native recording revision and no\n-- proposal can supply its own provenance. The public reader composes its\n-- candidate disclosure check against the same snapshot.\nLEFT JOIN LATERAL (\n  SELECT jsonb_build_object('kind', f.kind, 'language', f.language, 'property', f.property,\n    'statement_id', f.statement_id, 'operation', f.operation, 'body', f.body,\n    'fact_release', revision.release, 'fact_revision', revision.revision) AS fact\n  FROM LATERAL (\n    SELECT h.operation FROM semantic.fact h\n    WHERE (h.route,h.subject_id,h.slot_id)=(page.route,page.subject_id,payload.slot_id)\n    ORDER BY h.log_seq DESC LIMIT 1\n  ) head\n  CROSS JOIN LATERAL (\n    SELECT s.kind,s.language,s.property,s.statement_id,s.operation,s.body,s.recorded_transaction_id,s.relation\n    FROM semantic.fact s\n    WHERE (s.route,s.subject_id,s.slot_id,s.statement_id)=\n          (page.route,page.subject_id,payload.slot_id,page.statement_id)\n      AND s.statement_id IS NOT NULL AND s.kind='statement'\n    ORDER BY s.log_seq DESC LIMIT 1\n  ) f\n  CROSS JOIN LATERAL (\n    SELECT min(r.revision) AS revision,min(r.release) AS release\n    FROM (\n      SELECT revision,release,source FROM semantic.revision\n      WHERE (route,subject_id,recorded_transaction_id)=(page.route,page.subject_id,f.recorded_transaction_id)\n      LIMIT 2\n    ) r\n    HAVING count(*)=1 AND bool_and(r.source IS NULL OR r.source='null'::jsonb)\n  ) revision\n  WHERE :prove_native::boolean AND head.operation<>'expand' AND f.operation='assert'\n    AND f.property=wanted.property AND f.relation AND octet_length(f.body::text)<=8192\n    AND EXISTS (SELECT FROM semantic.subject s\n      WHERE (s.route,s.subject_id)=(page.route,page.subject_id) AND s.visibility='visible')\n    AND NOT EXISTS (SELECT FROM semantic.candidate c\n      WHERE (c.route,c.subject_id,c.candidate_id)=(page.route,page.subject_id,page.statement_id))\n) native ON true\nORDER BY wanted.property, page.order_key, page.target_subject_id, page.statement_id;\n";
export declare const params: readonly ["properties", "route", "subject_id", "page_limit", "prove_native"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "property";
            decode(value: string): string;
        }, {
            readonly name: "slot";
            decode(value: string): string;
        }, {
            readonly name: "statement";
            decode(value: string): string;
        }, {
            readonly name: "target";
            decode(value: string): string;
        }, {
            readonly name: "external";
            decode(value: string): string;
        }, {
            readonly name: "value";
            decode(value: string): "value" | "somevalue" | "novalue";
        }, {
            readonly name: "order_key";
            decode(value: string): string;
        }, {
            readonly name: "native_fact";
            decode(value: string): {
                kind: "label" | "description" | "alias" | "statement";
                language: string | null;
                property: string;
                statement_id: string;
                operation: "assert" | "retract" | "expand";
                body: Json;
                fact_release: string | null;
                fact_revision: number | null;
            };
        }];
    };
}
/**
 * Global links have no overriding layer. Seek each declared relation independently
 * so a large property cannot consume another property's preview or sentinel.
 *
 * ```sql
 * SELECT wanted.property, payload.slot_id::text AS slot, page.statement_id::text AS statement,
 *        NULLIF(page.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
 *        payload.external, payload.value, page.order_key, native.fact AS native_fact
 * FROM unnest(:properties::text[]) AS wanted(property)
 * CROSS JOIN LATERAL (
 *   SELECT links.route, links.subject_id, links.statement_id, links.target_subject_id, links.order_key
 *   FROM semantic.outbound_link AS links
 *   WHERE links.route = :route::integer AND links.subject_id = :subject_id::uuid
 *     AND links.present AND links.relation
 *     AND links.context_id = '00000000-0000-8000-8000-000000000000'::uuid
 *     AND links.property = wanted.property AND links.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
 *     AND (links.order_key, links.target_subject_id, links.statement_id) >
 *         ('' COLLATE "C", '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
 *   ORDER BY links.order_key, links.target_subject_id, links.statement_id
 *   LIMIT :page_limit::integer
 * ) AS page
 * -- The live-key index also carries relation. Read payloads after applying the per-property limit.
 * JOIN semantic.outbound_link AS payload
 *   ON payload.route = page.route AND payload.subject_id = page.subject_id
 *  AND payload.context_id = '00000000-0000-8000-8000-000000000000'::uuid
 *  AND payload.property = wanted.property AND payload.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
 *  -- An exact range keeps all three cursor fields on the primary key, including after an order change.
 *  AND (payload.order_key, payload.target_subject_id, payload.statement_id) BETWEEN
 *      (page.order_key, page.target_subject_id, page.statement_id) AND
 *      (page.order_key, page.target_subject_id, page.statement_id)
 * -- Only an exact compact assertion with one native recording revision and no
 * -- proposal can supply its own provenance. The public reader composes its
 * -- candidate disclosure check against the same snapshot.
 * LEFT JOIN LATERAL (
 *   SELECT jsonb_build_object('kind', f.kind, 'language', f.language, 'property', f.property,
 *     'statement_id', f.statement_id, 'operation', f.operation, 'body', f.body,
 *     'fact_release', revision.release, 'fact_revision', revision.revision) AS fact
 *   FROM LATERAL (
 *     SELECT h.operation FROM semantic.fact h
 *     WHERE (h.route,h.subject_id,h.slot_id)=(page.route,page.subject_id,payload.slot_id)
 *     ORDER BY h.log_seq DESC LIMIT 1
 *   ) head
 *   CROSS JOIN LATERAL (
 *     SELECT s.kind,s.language,s.property,s.statement_id,s.operation,s.body,s.recorded_transaction_id,s.relation
 *     FROM semantic.fact s
 *     WHERE (s.route,s.subject_id,s.slot_id,s.statement_id)=
 *           (page.route,page.subject_id,payload.slot_id,page.statement_id)
 *       AND s.statement_id IS NOT NULL AND s.kind='statement'
 *     ORDER BY s.log_seq DESC LIMIT 1
 *   ) f
 *   CROSS JOIN LATERAL (
 *     SELECT min(r.revision) AS revision,min(r.release) AS release
 *     FROM (
 *       SELECT revision,release,source FROM semantic.revision
 *       WHERE (route,subject_id,recorded_transaction_id)=(page.route,page.subject_id,f.recorded_transaction_id)
 *       LIMIT 2
 *     ) r
 *     HAVING count(*)=1 AND bool_and(r.source IS NULL OR r.source='null'::jsonb)
 *   ) revision
 *   WHERE :prove_native::boolean AND head.operation<>'expand' AND f.operation='assert'
 *     AND f.property=wanted.property AND f.relation AND octet_length(f.body::text)<=8192
 *     AND EXISTS (SELECT FROM semantic.subject s
 *       WHERE (s.route,s.subject_id)=(page.route,page.subject_id) AND s.visibility='visible')
 *     AND NOT EXISTS (SELECT FROM semantic.candidate c
 *       WHERE (c.route,c.subject_id,c.candidate_id)=(page.route,page.subject_id,page.statement_id))
 * ) native ON true
 * ORDER BY wanted.property, page.order_key, page.target_subject_id, page.statement_id;
 * ```
 *
 * Postgres reads every row of outbound_link: no index serves its filter (context_id = '00000000-0000-8000-8000-000000000000'::uuid) AND (filter_value = '00000000-0000-0000-0000-000000000000'::uuid).
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-19
 */
declare const subjectGlobalLinkPreviews: Query<{
    properties: string[];
    route: number;
    subject_id: string;
    page_limit: number;
    prove_native: boolean;
}, {
    property: string;
    slot: string;
    statement: string;
    target: string | null;
    external: string | null;
    value: "value" | "somevalue" | "novalue";
    order_key: string;
    native_fact: {
        kind: "label" | "description" | "alias" | "statement";
        language: string | null;
        property: string;
        statement_id: string;
        operation: "assert" | "retract" | "expand";
        body: Json;
        fact_release: string | null;
        fact_revision: number | null;
    } | null;
}, "many", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * -- Global links have no overriding layer. Seek each declared relation independently
     * -- so a large property cannot consume another property's preview or sentinel.
     * SELECT wanted.property, payload.slot_id::text AS slot, page.statement_id::text AS statement,
     *        NULLIF(page.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
     *        payload.external, payload.value, page.order_key, native.fact AS native_fact
     * FROM unnest($1::text[]) AS wanted(property)
     * CROSS JOIN LATERAL (
     *   SELECT links.route, links.subject_id, links.statement_id, links.target_subject_id, links.order_key
     *   FROM semantic.outbound_link AS links
     *   WHERE links.route = $2::integer AND links.subject_id = $3::uuid
     *     AND links.present AND links.relation
     *     AND links.context_id = '00000000-0000-8000-8000-000000000000'::uuid
     *     AND links.property = wanted.property AND links.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
     *     AND (links.order_key, links.target_subject_id, links.statement_id) >
     *         ('' COLLATE "C", '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
     *   ORDER BY links.order_key, links.target_subject_id, links.statement_id
     *   LIMIT $4::integer
     * ) AS page
     * -- The live-key index also carries relation. Read payloads after applying the per-property limit.
     * JOIN semantic.outbound_link AS payload
     *   ON payload.route = page.route AND payload.subject_id = page.subject_id
     *  AND payload.context_id = '00000000-0000-8000-8000-000000000000'::uuid
     *  AND payload.property = wanted.property AND payload.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
     *  -- An exact range keeps all three cursor fields on the primary key, including after an order change.
     *  AND (payload.order_key, payload.target_subject_id, payload.statement_id) BETWEEN
     *      (page.order_key, page.target_subject_id, page.statement_id) AND
     *      (page.order_key, page.target_subject_id, page.statement_id)
     * -- Only an exact compact assertion with one native recording revision and no
     * -- proposal can supply its own provenance. The public reader composes its
     * -- candidate disclosure check against the same snapshot.
     * LEFT JOIN LATERAL (
     *   SELECT jsonb_build_object('kind', f.kind, 'language', f.language, 'property', f.property,
     *     'statement_id', f.statement_id, 'operation', f.operation, 'body', f.body,
     *     'fact_release', revision.release, 'fact_revision', revision.revision) AS fact
     *   FROM LATERAL (
     *     SELECT h.operation FROM semantic.fact h
     *     WHERE (h.route,h.subject_id,h.slot_id)=(page.route,page.subject_id,payload.slot_id)
     *     ORDER BY h.log_seq DESC LIMIT 1
     *   ) head
     *   CROSS JOIN LATERAL (
     *     SELECT s.kind,s.language,s.property,s.statement_id,s.operation,s.body,s.recorded_transaction_id,s.relation
     *     FROM semantic.fact s
     *     WHERE (s.route,s.subject_id,s.slot_id,s.statement_id)=
     *           (page.route,page.subject_id,payload.slot_id,page.statement_id)
     *       AND s.statement_id IS NOT NULL AND s.kind='statement'
     *     ORDER BY s.log_seq DESC LIMIT 1
     *   ) f
     *   CROSS JOIN LATERAL (
     *     SELECT min(r.revision) AS revision,min(r.release) AS release
     *     FROM (
     *       SELECT revision,release,source FROM semantic.revision
     *       WHERE (route,subject_id,recorded_transaction_id)=(page.route,page.subject_id,f.recorded_transaction_id)
     *       LIMIT 2
     *     ) r
     *     HAVING count(*)=1 AND bool_and(r.source IS NULL OR r.source='null'::jsonb)
     *   ) revision
     *   WHERE $5::boolean AND head.operation<>'expand' AND f.operation='assert'
     *     AND f.property=wanted.property AND f.relation AND octet_length(f.body::text)<=8192
     *     AND EXISTS (SELECT FROM semantic.subject s
     *       WHERE (s.route,s.subject_id)=(page.route,page.subject_id) AND s.visibility='visible')
     *     AND NOT EXISTS (SELECT FROM semantic.candidate c
     *       WHERE (c.route,c.subject_id,c.candidate_id)=(page.route,page.subject_id,page.statement_id))
     * ) native ON true
     * ORDER BY wanted.property, page.order_key, page.target_subject_id, page.statement_id;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default subjectGlobalLinkPreviews;
