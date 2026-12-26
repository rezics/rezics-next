import type { Json, JsonInput, Query, QueryColumns } from "reylo";
export type Params = {
    keys: JsonInput;
};
export type Row = {
    kind: "board";
    id: string;
    thread_id: string | null;
    board_id: string | null;
    parent_id: string | null;
    author_id: string | null;
    head_id: string | null;
    first_post_id: string | null;
    title: string;
    visibility: "published";
    security_revision: string;
    pin_revision: string;
    availability: "available";
    created_at: string;
    revised_at: string | null;
    licence: string | null;
    subject_ids: (string | null)[] | null;
    media_ids: (string | null)[] | null;
    body: Uint8Array | null;
    sha256: Uint8Array | null;
    thread_kind: string | null;
    board_purpose: "discussion" | "reviews";
    vote_citation: Json;
    realm_id: string | null;
    deleted_at: string | null;
    restorable: false;
    decision_id: string | null;
    revision_restriction: string | null;
    revision_restriction_decision_id: string | null;
    matches: boolean | null;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "-- One board row-kind statement, driven by full route/identity keys.\nWITH input AS NOT MATERIALIZED (\n  SELECT k.route, k.id\n  FROM jsonb_to_recordset($1::jsonb) AS k(route integer, id uuid)\n)\nSELECT 'board'::text AS kind, b.board_id AS id, NULL::uuid AS thread_id,\n       NULL::uuid AS board_id, NULL::uuid AS parent_id, NULL::uuid AS author_id,\n       NULL::uuid AS head_id, NULL::uuid AS first_post_id, b.title AS title,\n       b.visibility AS visibility, b.security_revision::text AS security_revision,\n       b.pin_revision::text AS pin_revision,\n       'available'::text AS availability, b.created_at AS created_at,\n       NULL::timestamptz AS revised_at, NULL::text AS licence,\n       NULL::uuid[] AS subject_ids, NULL::uuid[] AS media_ids,\n       NULL::bytea AS body, NULL::bytea AS sha256, NULL::text AS thread_kind,\n       b.purpose AS board_purpose, NULL::jsonb AS vote_citation, b.realm_id AS realm_id,\n       NULL::timestamptz AS deleted_at, false AS restorable, NULL::uuid AS decision_id,\n       NULL::text AS revision_restriction, NULL::uuid AS revision_restriction_decision_id,\n       NULL::boolean AS matches\nFROM input i\nCROSS JOIN LATERAL (\n  SELECT b.board_id, b.title, b.visibility, b.security_revision, b.pin_revision, b.created_at, b.purpose, b.realm_id\n  FROM content.publication_policy b\n  WHERE b.route = i.route AND b.board_id = i.id\n  LIMIT 1\n) b;";
export declare const raw: "-- One board row-kind statement, driven by full route/identity keys.\nWITH input AS NOT MATERIALIZED (\n  SELECT k.route, k.id\n  FROM jsonb_to_recordset(:keys::jsonb) AS k(route integer, id uuid)\n)\nSELECT 'board'::text AS kind, b.board_id AS id, NULL::uuid AS thread_id,\n       NULL::uuid AS board_id, NULL::uuid AS parent_id, NULL::uuid AS author_id,\n       NULL::uuid AS head_id, NULL::uuid AS first_post_id, b.title AS title,\n       b.visibility AS visibility, b.security_revision::text AS security_revision,\n       b.pin_revision::text AS pin_revision,\n       'available'::text AS availability, b.created_at AS created_at,\n       NULL::timestamptz AS revised_at, NULL::text AS licence,\n       NULL::uuid[] AS subject_ids, NULL::uuid[] AS media_ids,\n       NULL::bytea AS body, NULL::bytea AS sha256, NULL::text AS thread_kind,\n       b.purpose AS board_purpose, NULL::jsonb AS vote_citation, b.realm_id AS realm_id,\n       NULL::timestamptz AS deleted_at, false AS restorable, NULL::uuid AS decision_id,\n       NULL::text AS revision_restriction, NULL::uuid AS revision_restriction_decision_id,\n       NULL::boolean AS matches\nFROM input i\nCROSS JOIN LATERAL (\n  SELECT b.board_id, b.title, b.visibility, b.security_revision, b.pin_revision, b.created_at, b.purpose, b.realm_id\n  FROM content.publication_policy b\n  WHERE b.route = i.route AND b.board_id = i.id\n  LIMIT 1\n) b;\n";
export declare const params: readonly ["keys"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "kind";
            decode(value: string): "board";
        }, {
            readonly name: "id";
            decode(value: string): string;
        }, {
            readonly name: "thread_id";
            decode(value: string): string;
        }, {
            readonly name: "board_id";
            decode(value: string): string;
        }, {
            readonly name: "parent_id";
            decode(value: string): string;
        }, {
            readonly name: "author_id";
            decode(value: string): string;
        }, {
            readonly name: "head_id";
            decode(value: string): string;
        }, {
            readonly name: "first_post_id";
            decode(value: string): string;
        }, {
            readonly name: "title";
            decode(value: string): string;
        }, {
            readonly name: "visibility";
            decode(value: string): "published";
        }, {
            readonly name: "security_revision";
            decode(value: string): string;
        }, {
            readonly name: "pin_revision";
            decode(value: string): string;
        }, {
            readonly name: "availability";
            decode(value: string): "available";
        }, {
            readonly name: "created_at";
            decode(value: string): string;
        }, {
            readonly name: "revised_at";
            decode(value: string): string;
        }, {
            readonly name: "licence";
            decode(value: string): string;
        }, {
            readonly name: "subject_ids";
            decode(value: string): (string | null)[];
        }, {
            readonly name: "media_ids";
            decode(value: string): (string | null)[];
        }, {
            readonly name: "body";
            decode(value: string): Uint8Array;
        }, {
            readonly name: "sha256";
            decode(value: string): Uint8Array;
        }, {
            readonly name: "thread_kind";
            decode(value: string): string;
        }, {
            readonly name: "board_purpose";
            decode(value: string): "discussion" | "reviews";
        }, {
            readonly name: "vote_citation";
            decode(value: string): Json;
        }, {
            readonly name: "realm_id";
            decode(value: string): string;
        }, {
            readonly name: "deleted_at";
            decode(value: string): string;
        }, {
            readonly name: "restorable";
            decode(value: string): false;
        }, {
            readonly name: "decision_id";
            decode(value: string): string;
        }, {
            readonly name: "revision_restriction";
            decode(value: string): string;
        }, {
            readonly name: "revision_restriction_decision_id";
            decode(value: string): string;
        }, {
            readonly name: "matches";
            decode(value: string): boolean;
        }];
    };
}
/**
 * One board row-kind statement, driven by full route/identity keys.
 *
 * ```sql
 * WITH input AS NOT MATERIALIZED (
 *   SELECT k.route, k.id
 *   FROM jsonb_to_recordset(:keys::jsonb) AS k(route integer, id uuid)
 * )
 * SELECT 'board'::text AS kind, b.board_id AS id, NULL::uuid AS thread_id,
 *        NULL::uuid AS board_id, NULL::uuid AS parent_id, NULL::uuid AS author_id,
 *        NULL::uuid AS head_id, NULL::uuid AS first_post_id, b.title AS title,
 *        b.visibility AS visibility, b.security_revision::text AS security_revision,
 *        b.pin_revision::text AS pin_revision,
 *        'available'::text AS availability, b.created_at AS created_at,
 *        NULL::timestamptz AS revised_at, NULL::text AS licence,
 *        NULL::uuid[] AS subject_ids, NULL::uuid[] AS media_ids,
 *        NULL::bytea AS body, NULL::bytea AS sha256, NULL::text AS thread_kind,
 *        b.purpose AS board_purpose, NULL::jsonb AS vote_citation, b.realm_id AS realm_id,
 *        NULL::timestamptz AS deleted_at, false AS restorable, NULL::uuid AS decision_id,
 *        NULL::text AS revision_restriction, NULL::uuid AS revision_restriction_decision_id,
 *        NULL::boolean AS matches
 * FROM input i
 * CROSS JOIN LATERAL (
 *   SELECT b.board_id, b.title, b.visibility, b.security_revision, b.pin_revision, b.created_at, b.purpose, b.realm_id
 *   FROM content.publication_policy b
 *   WHERE b.route = i.route AND b.board_id = i.id
 *   LIMIT 1
 * ) b;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const readBoardBatch: Query<{
    keys: JsonInput;
}, {
    kind: "board";
    id: string;
    thread_id: string | null;
    board_id: string | null;
    parent_id: string | null;
    author_id: string | null;
    head_id: string | null;
    first_post_id: string | null;
    title: string;
    visibility: "published";
    security_revision: string;
    pin_revision: string;
    availability: "available";
    created_at: string;
    revised_at: string | null;
    licence: string | null;
    subject_ids: (string | null)[] | null;
    media_ids: (string | null)[] | null;
    body: Uint8Array | null;
    sha256: Uint8Array | null;
    thread_kind: string | null;
    board_purpose: "discussion" | "reviews";
    vote_citation: Json;
    realm_id: string | null;
    deleted_at: string | null;
    restorable: false;
    decision_id: string | null;
    revision_restriction: string | null;
    revision_restriction_decision_id: string | null;
    matches: boolean | null;
}, "many", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * -- One board row-kind statement, driven by full route/identity keys.
     * WITH input AS NOT MATERIALIZED (
     *   SELECT k.route, k.id
     *   FROM jsonb_to_recordset($1::jsonb) AS k(route integer, id uuid)
     * )
     * SELECT 'board'::text AS kind, b.board_id AS id, NULL::uuid AS thread_id,
     *        NULL::uuid AS board_id, NULL::uuid AS parent_id, NULL::uuid AS author_id,
     *        NULL::uuid AS head_id, NULL::uuid AS first_post_id, b.title AS title,
     *        b.visibility AS visibility, b.security_revision::text AS security_revision,
     *        b.pin_revision::text AS pin_revision,
     *        'available'::text AS availability, b.created_at AS created_at,
     *        NULL::timestamptz AS revised_at, NULL::text AS licence,
     *        NULL::uuid[] AS subject_ids, NULL::uuid[] AS media_ids,
     *        NULL::bytea AS body, NULL::bytea AS sha256, NULL::text AS thread_kind,
     *        b.purpose AS board_purpose, NULL::jsonb AS vote_citation, b.realm_id AS realm_id,
     *        NULL::timestamptz AS deleted_at, false AS restorable, NULL::uuid AS decision_id,
     *        NULL::text AS revision_restriction, NULL::uuid AS revision_restriction_decision_id,
     *        NULL::boolean AS matches
     * FROM input i
     * CROSS JOIN LATERAL (
     *   SELECT b.board_id, b.title, b.visibility, b.security_revision, b.pin_revision, b.created_at, b.purpose, b.realm_id
     *   FROM content.publication_policy b
     *   WHERE b.route = i.route AND b.board_id = i.id
     *   LIMIT 1
     * ) b;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default readBoardBatch;
