import type { Query, QueryColumns } from "reylo";
type Id<T, K extends string> = T & {
    readonly "~reylo:id"?: K;
};
export type Params = {
    question_id: string;
};
export type Row = {
    id: Id<string, "rating.question.id">;
    ownerId: string | null;
    realmId: string | null;
    meaning: string | null;
    revision: number;
    label: string;
    grain: "work" | "release" | "episode" | "character";
    minimumUnits: number;
    maximumUnits: number;
    stepUnits: number;
    lifecycleState: string;
    lifecycleRevision: number;
    presentationLabel: string | null;
    labelRevision: number | null;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT q.id, q.owner_id AS \"ownerId\", q.realm_id AS \"realmId\", q.meaning, q.revision, q.label,\n       q.grain, q.minimum_units AS \"minimumUnits\", q.maximum_units AS \"maximumUnits\", q.step_units AS \"stepUnits\",\n       COALESCE(lifecycle.state, 'active') AS \"lifecycleState\",\n       COALESCE(lifecycle.revision, 1) AS \"lifecycleRevision\",\n       h.label AS \"presentationLabel\", h.revision AS \"labelRevision\"\nFROM rating.question q\nLEFT JOIN rating.question_label_head h ON h.question_id = q.id\nLEFT JOIN rating.question_lifecycle lifecycle ON lifecycle.question_id = q.id\nWHERE q.id = $1::uuid;";
export declare const raw: "SELECT q.id, q.owner_id AS \"ownerId\", q.realm_id AS \"realmId\", q.meaning, q.revision, q.label,\n       q.grain, q.minimum_units AS \"minimumUnits\", q.maximum_units AS \"maximumUnits\", q.step_units AS \"stepUnits\",\n       COALESCE(lifecycle.state, 'active') AS \"lifecycleState\",\n       COALESCE(lifecycle.revision, 1) AS \"lifecycleRevision\",\n       h.label AS \"presentationLabel\", h.revision AS \"labelRevision\"\nFROM rating.question q\nLEFT JOIN rating.question_label_head h ON h.question_id = q.id\nLEFT JOIN rating.question_lifecycle lifecycle ON lifecycle.question_id = q.id\nWHERE q.id = :question_id::uuid;\n";
export declare const params: readonly ["question_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "id";
            decode(value: string): Id<string, "rating.question.id">;
        }, {
            readonly name: "ownerId";
            decode(value: string): string;
        }, {
            readonly name: "realmId";
            decode(value: string): string;
        }, {
            readonly name: "meaning";
            decode(value: string): string;
        }, {
            readonly name: "revision";
            decode(value: string): number;
        }, {
            readonly name: "label";
            decode(value: string): string;
        }, {
            readonly name: "grain";
            decode(value: string): "work" | "release" | "episode" | "character";
        }, {
            readonly name: "minimumUnits";
            decode(value: string): number;
        }, {
            readonly name: "maximumUnits";
            decode(value: string): number;
        }, {
            readonly name: "stepUnits";
            decode(value: string): number;
        }, {
            readonly name: "lifecycleState";
            decode(value: string): string;
        }, {
            readonly name: "lifecycleRevision";
            decode(value: string): number;
        }, {
            readonly name: "presentationLabel";
            decode(value: string): string;
        }, {
            readonly name: "labelRevision";
            decode(value: string): number;
        }];
    };
}
/**
 * ```sql
 * SELECT q.id, q.owner_id AS "ownerId", q.realm_id AS "realmId", q.meaning, q.revision, q.label,
 *        q.grain, q.minimum_units AS "minimumUnits", q.maximum_units AS "maximumUnits", q.step_units AS "stepUnits",
 *        COALESCE(lifecycle.state, 'active') AS "lifecycleState",
 *        COALESCE(lifecycle.revision, 1) AS "lifecycleRevision",
 *        h.label AS "presentationLabel", h.revision AS "labelRevision"
 * FROM rating.question q
 * LEFT JOIN rating.question_label_head h ON h.question_id = q.id
 * LEFT JOIN rating.question_lifecycle lifecycle ON lifecycle.question_id = q.id
 * WHERE q.id = :question_id::uuid;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const questionRead: Query<{
    question_id: string;
}, {
    id: Id<string, "rating.question.id">;
    ownerId: string | null;
    realmId: string | null;
    meaning: string | null;
    revision: number;
    label: string;
    grain: "work" | "release" | "episode" | "character";
    minimumUnits: number;
    maximumUnits: number;
    stepUnits: number;
    lifecycleState: string;
    lifecycleRevision: number;
    presentationLabel: string | null;
    labelRevision: number | null;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT q.id, q.owner_id AS "ownerId", q.realm_id AS "realmId", q.meaning, q.revision, q.label,
     *        q.grain, q.minimum_units AS "minimumUnits", q.maximum_units AS "maximumUnits", q.step_units AS "stepUnits",
     *        COALESCE(lifecycle.state, 'active') AS "lifecycleState",
     *        COALESCE(lifecycle.revision, 1) AS "lifecycleRevision",
     *        h.label AS "presentationLabel", h.revision AS "labelRevision"
     * FROM rating.question q
     * LEFT JOIN rating.question_label_head h ON h.question_id = q.id
     * LEFT JOIN rating.question_lifecycle lifecycle ON lifecycle.question_id = q.id
     * WHERE q.id = $1::uuid;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default questionRead;
