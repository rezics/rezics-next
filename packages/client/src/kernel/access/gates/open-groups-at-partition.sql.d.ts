import type { Query, QueryColumns } from "reylo";
type Id<T, K extends string> = T & {
    readonly "~reylo:id"?: K;
};
export type Params = {
    at: string;
    groups: string[];
    partition_no: Id<number, "core.partition.partition_no">;
};
export type Row = {
    at: string;
    writeState: "active" | "fenced" | "moved" | null;
    movedTo: string | null;
    opened: (string | null)[];
};
export type QueryError = import("reylo").QueryError<"postgres">;
export declare const sql: "-- unbound: one Global partition primary-key probe and one temporal seek per requested group.\nWITH instant AS MATERIALIZED (\n  SELECT COALESCE(NULLIF($1::text, '')::timestamptz, transaction_timestamp()) AS at\n)\nSELECT instant.at::text AS at, p.write_state AS \"writeState\", p.moved_to AS \"movedTo\",\n       ARRAY(\n         SELECT wanted.group_name\n         FROM unnest($2::text[]) AS wanted(group_name)\n         WHERE p.write_state <> 'moved'\n           AND EXISTS (\n             SELECT 1\n             FROM access.exposure_opening opening\n             WHERE opening.route = 0 AND opening.\"group\" = wanted.group_name\n               AND opening.valid @> instant.at\n           )\n       ) AS opened\nFROM instant\nLEFT JOIN core.partition p ON p.partition_no = $3\nLIMIT 1;";
export declare const raw: "-- unbound: one Global partition primary-key probe and one temporal seek per requested group.\nWITH instant AS MATERIALIZED (\n  SELECT COALESCE(NULLIF(:at::text, '')::timestamptz, transaction_timestamp()) AS at\n)\nSELECT instant.at::text AS at, p.write_state AS \"writeState\", p.moved_to AS \"movedTo\",\n       ARRAY(\n         SELECT wanted.group_name\n         FROM unnest(:groups::text[]) AS wanted(group_name)\n         WHERE p.write_state <> 'moved'\n           AND EXISTS (\n             SELECT 1\n             FROM access.exposure_opening opening\n             WHERE opening.route = 0 AND opening.\"group\" = wanted.group_name\n               AND opening.valid @> instant.at\n           )\n       ) AS opened\nFROM instant\nLEFT JOIN core.partition p ON p.partition_no = :partition_no\nLIMIT 1;\n";
export declare const params: readonly ["at", "groups", "partition_no"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "at";
            decode(value: string): string;
        }, {
            readonly name: "writeState";
            decode(value: string): "active" | "fenced" | "moved";
        }, {
            readonly name: "movedTo";
            decode(value: string): string;
        }, {
            readonly name: "opened";
            decode(value: string): (string | null)[];
        }];
    };
}
/**
 * unbound: one Global partition primary-key probe and one temporal seek per requested group.
 *
 * ```sql
 * WITH instant AS MATERIALIZED (
 *   SELECT COALESCE(NULLIF(:at::text, '')::timestamptz, transaction_timestamp()) AS at
 * )
 * SELECT instant.at::text AS at, p.write_state AS "writeState", p.moved_to AS "movedTo",
 *        ARRAY(
 *          SELECT wanted.group_name
 *          FROM unnest(:groups::text[]) AS wanted(group_name)
 *          WHERE p.write_state <> 'moved'
 *            AND EXISTS (
 *              SELECT 1
 *              FROM access.exposure_opening opening
 *              WHERE opening.route = 0 AND opening."group" = wanted.group_name
 *                AND opening.valid @> instant.at
 *            )
 *        ) AS opened
 * FROM instant
 * LEFT JOIN core.partition p ON p.partition_no = :partition_no
 * LIMIT 1;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const openGroupsAtPartition: Query<{
    at: string;
    groups: string[];
    partition_no: Id<number, "core.partition.partition_no">;
}, {
    at: string;
    writeState: "active" | "fenced" | "moved" | null;
    movedTo: string | null;
    opened: (string | null)[];
}, "one", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * -- unbound: one Global partition primary-key probe and one temporal seek per requested group.
     * WITH instant AS MATERIALIZED (
     *   SELECT COALESCE(NULLIF($1::text, '')::timestamptz, transaction_timestamp()) AS at
     * )
     * SELECT instant.at::text AS at, p.write_state AS "writeState", p.moved_to AS "movedTo",
     *        ARRAY(
     *          SELECT wanted.group_name
     *          FROM unnest($2::text[]) AS wanted(group_name)
     *          WHERE p.write_state <> 'moved'
     *            AND EXISTS (
     *              SELECT 1
     *              FROM access.exposure_opening opening
     *              WHERE opening.route = 0 AND opening."group" = wanted.group_name
     *                AND opening.valid @> instant.at
     *            )
     *        ) AS opened
     * FROM instant
     * LEFT JOIN core.partition p ON p.partition_no = $3
     * LIMIT 1;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default openGroupsAtPartition;
