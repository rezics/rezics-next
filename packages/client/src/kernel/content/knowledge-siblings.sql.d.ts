import type { Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    notebook_id: string;
};
export type Row = {
    placement_id: string;
    document_id: string;
    parent_id: string | null;
    position: string;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "-- Keep position numeric for indexed tuple comparisons. Reylo returns its exact decimal digits.\nSELECT p.placement_id, p.document_id, p.parent_id, p.position\nFROM content.knowledge_placement p\nWHERE p.route=$1 AND p.notebook_id=$2;";
export declare const raw: "-- Keep position numeric for indexed tuple comparisons. Reylo returns its exact decimal digits.\nSELECT p.placement_id, p.document_id, p.parent_id, p.position\nFROM content.knowledge_placement p\nWHERE p.route=:route AND p.notebook_id=:notebook_id;\n";
export declare const params: readonly ["route", "notebook_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "placement_id";
            decode(value: string): string;
        }, {
            readonly name: "document_id";
            decode(value: string): string;
        }, {
            readonly name: "parent_id";
            decode(value: string): string;
        }, {
            readonly name: "position";
            decode(value: string): string;
        }];
    };
}
/**
 * Keep position numeric for indexed tuple comparisons. Reylo returns its exact decimal digits.
 *
 * ```sql
 * SELECT p.placement_id, p.document_id, p.parent_id, p.position
 * FROM content.knowledge_placement p
 * WHERE p.route=:route AND p.notebook_id=:notebook_id;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const knowledgeSiblings: Query<{
    route: number;
    notebook_id: string;
}, {
    placement_id: string;
    document_id: string;
    parent_id: string | null;
    position: string;
}, "many", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * -- Keep position numeric for indexed tuple comparisons. Reylo returns its exact decimal digits.
     * SELECT p.placement_id, p.document_id, p.parent_id, p.position
     * FROM content.knowledge_placement p
     * WHERE p.route=$1 AND p.notebook_id=$2;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default knowledgeSiblings;
