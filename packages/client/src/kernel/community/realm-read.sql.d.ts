import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    id: string;
    at: string;
};
export type Row = {
    realm_id: string;
    address: string | null;
    visibility: "public" | "protected";
    context_id: string | null;
    state: "active" | "removed";
    head_revision_id: string;
    created_at: string;
    creator: string;
    ownership_state: string;
    orphaned_at: string | null;
    claim_eligible_at: string | null;
    predecessor: string | null;
    title: string;
    summary: string;
    votes: Json;
    presentation: Json;
    app_ids: (string | null)[];
    revision_created_at: string;
    author: string;
    inserted_here: boolean | null;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "-- Materialize the single identity before joining its exact head. Otherwise a\n-- reordered join can scan every revision of this Realm before checking the head.\nWITH input AS NOT MATERIALIZED (\n  SELECT $1::integer AS route, $2::uuid AS id, $3::timestamptz AS at\n), identity AS MATERIALIZED (\n  SELECT h.route, realm_id, visibility, context_id, state, head_revision_id, created_at, creator,\n         ownership_state, orphaned_at, claim_eligible_at,\n         h.xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here,\n         i.at\n  FROM community.realm AS h CROSS JOIN input i\n  WHERE h.route = i.route AND realm_id = i.id AND state = 'active'\n)\nSELECT s.realm_id, r.address, s.visibility, s.context_id, s.state, s.head_revision_id,\n       s.created_at::text, s.creator, s.ownership_state, s.orphaned_at::text, s.claim_eligible_at::text, r.predecessor, r.title, r.summary, r.votes, r.presentation, r.app_ids,\n       r.created_at::text AS revision_created_at, r.author,\n       s.inserted_here AND r.xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here\nFROM identity s\nCROSS JOIN input i\nJOIN community.realm_revision r\n  ON r.route = i.route AND r.realm_id = s.realm_id AND r.revision_id = s.head_revision_id\nWHERE s.created_at <= s.at AND r.created_at <= s.at\nLIMIT 1;";
export declare const raw: "-- Materialize the single identity before joining its exact head. Otherwise a\n-- reordered join can scan every revision of this Realm before checking the head.\nWITH input AS NOT MATERIALIZED (\n  SELECT :route::integer AS route, :id::uuid AS id, :at::timestamptz AS at\n), identity AS MATERIALIZED (\n  SELECT h.route, realm_id, visibility, context_id, state, head_revision_id, created_at, creator,\n         ownership_state, orphaned_at, claim_eligible_at,\n         h.xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here,\n         i.at\n  FROM community.realm AS h CROSS JOIN input i\n  WHERE h.route = i.route AND realm_id = i.id AND state = 'active'\n)\nSELECT s.realm_id, r.address, s.visibility, s.context_id, s.state, s.head_revision_id,\n       s.created_at::text, s.creator, s.ownership_state, s.orphaned_at::text, s.claim_eligible_at::text, r.predecessor, r.title, r.summary, r.votes, r.presentation, r.app_ids,\n       r.created_at::text AS revision_created_at, r.author,\n       s.inserted_here AND r.xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here\nFROM identity s\nCROSS JOIN input i\nJOIN community.realm_revision r\n  ON r.route = i.route AND r.realm_id = s.realm_id AND r.revision_id = s.head_revision_id\nWHERE s.created_at <= s.at AND r.created_at <= s.at\nLIMIT 1;\n";
export declare const params: readonly ["route", "id", "at"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "realm_id";
            decode(value: string): string;
        }, {
            readonly name: "address";
            decode(value: string): string;
        }, {
            readonly name: "visibility";
            decode(value: string): "public" | "protected";
        }, {
            readonly name: "context_id";
            decode(value: string): string;
        }, {
            readonly name: "state";
            decode(value: string): "active" | "removed";
        }, {
            readonly name: "head_revision_id";
            decode(value: string): string;
        }, {
            readonly name: "created_at";
            decode(value: string): string;
        }, {
            readonly name: "creator";
            decode(value: string): string;
        }, {
            readonly name: "ownership_state";
            decode(value: string): string;
        }, {
            readonly name: "orphaned_at";
            decode(value: string): string;
        }, {
            readonly name: "claim_eligible_at";
            decode(value: string): string;
        }, {
            readonly name: "predecessor";
            decode(value: string): string;
        }, {
            readonly name: "title";
            decode(value: string): string;
        }, {
            readonly name: "summary";
            decode(value: string): string;
        }, {
            readonly name: "votes";
            decode(value: string): Json;
        }, {
            readonly name: "presentation";
            decode(value: string): Json;
        }, {
            readonly name: "app_ids";
            decode(value: string): (string | null)[];
        }, {
            readonly name: "revision_created_at";
            decode(value: string): string;
        }, {
            readonly name: "author";
            decode(value: string): string;
        }, {
            readonly name: "inserted_here";
            decode(value: string): boolean;
        }];
    };
}
/**
 * Materialize the single identity before joining its exact head. Otherwise a
 * reordered join can scan every revision of this Realm before checking the head.
 *
 * ```sql
 * WITH input AS NOT MATERIALIZED (
 *   SELECT :route::integer AS route, :id::uuid AS id, :at::timestamptz AS at
 * ), identity AS MATERIALIZED (
 *   SELECT h.route, realm_id, visibility, context_id, state, head_revision_id, created_at, creator,
 *          ownership_state, orphaned_at, claim_eligible_at,
 *          h.xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here,
 *          i.at
 *   FROM community.realm AS h CROSS JOIN input i
 *   WHERE h.route = i.route AND realm_id = i.id AND state = 'active'
 * )
 * SELECT s.realm_id, r.address, s.visibility, s.context_id, s.state, s.head_revision_id,
 *        s.created_at::text, s.creator, s.ownership_state, s.orphaned_at::text, s.claim_eligible_at::text, r.predecessor, r.title, r.summary, r.votes, r.presentation, r.app_ids,
 *        r.created_at::text AS revision_created_at, r.author,
 *        s.inserted_here AND r.xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here
 * FROM identity s
 * CROSS JOIN input i
 * JOIN community.realm_revision r
 *   ON r.route = i.route AND r.realm_id = s.realm_id AND r.revision_id = s.head_revision_id
 * WHERE s.created_at <= s.at AND r.created_at <= s.at
 * LIMIT 1;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const realmRead: Query<{
    route: number;
    id: string;
    at: string;
}, {
    realm_id: string;
    address: string | null;
    visibility: "public" | "protected";
    context_id: string | null;
    state: "active" | "removed";
    head_revision_id: string;
    created_at: string;
    creator: string;
    ownership_state: string;
    orphaned_at: string | null;
    claim_eligible_at: string | null;
    predecessor: string | null;
    title: string;
    summary: string;
    votes: Json;
    presentation: Json;
    app_ids: (string | null)[];
    revision_created_at: string;
    author: string;
    inserted_here: boolean | null;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * -- Materialize the single identity before joining its exact head. Otherwise a
     * -- reordered join can scan every revision of this Realm before checking the head.
     * WITH input AS NOT MATERIALIZED (
     *   SELECT $1::integer AS route, $2::uuid AS id, $3::timestamptz AS at
     * ), identity AS MATERIALIZED (
     *   SELECT h.route, realm_id, visibility, context_id, state, head_revision_id, created_at, creator,
     *          ownership_state, orphaned_at, claim_eligible_at,
     *          h.xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here,
     *          i.at
     *   FROM community.realm AS h CROSS JOIN input i
     *   WHERE h.route = i.route AND realm_id = i.id AND state = 'active'
     * )
     * SELECT s.realm_id, r.address, s.visibility, s.context_id, s.state, s.head_revision_id,
     *        s.created_at::text, s.creator, s.ownership_state, s.orphaned_at::text, s.claim_eligible_at::text, r.predecessor, r.title, r.summary, r.votes, r.presentation, r.app_ids,
     *        r.created_at::text AS revision_created_at, r.author,
     *        s.inserted_here AND r.xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here
     * FROM identity s
     * CROSS JOIN input i
     * JOIN community.realm_revision r
     *   ON r.route = i.route AND r.realm_id = s.realm_id AND r.revision_id = s.head_revision_id
     * WHERE s.created_at <= s.at AND r.created_at <= s.at
     * LIMIT 1;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default realmRead;
