import type { Query, QueryColumns } from "reylo";
type Id<T, K extends string> = T & {
    readonly "~reylo:id"?: K;
};
export type Params = {
    route: number;
    subject_id: string;
    partition_no: number;
    link_consumer: string;
    observe_global_heads: boolean;
};
export type Row = {
    visibility: "visible" | "hidden" | "taken_down";
    securityRevision: string;
    redirect: string | null;
    partitionNo: Id<number, "core.partition.partition_no">;
    epoch: number;
    position: string;
    revision: number | null;
    globalReleaseDigest: string | null;
    globalReleaseHead: number | null;
    globalExtensionDigest: string | null;
    globalExtensionHead: number | null;
    anchorLinksCovered: boolean;
};
export type QueryError = import("reylo").QueryError<"postgres">;
export declare const sql: "WITH input AS NOT MATERIALIZED (\n  SELECT $1::integer AS route,\n         $2::uuid AS subject_id,\n         $3::integer AS partition_no,\n         $4::text AS link_consumer,\n         $5::boolean AS observe_global_heads\n)\nSELECT subject.visibility, subject.security_revision::text AS \"securityRevision\",\n       redirect.target::text AS redirect,\n       p.partition_no AS \"partitionNo\", p.epoch, p.position::text AS position,\n       latest.revision, heads.digest AS \"globalReleaseDigest\", heads.head AS \"globalReleaseHead\",\n       heads.extension_digest AS \"globalExtensionDigest\", heads.extension_head AS \"globalExtensionHead\",\n       CASE WHEN input.link_consumer <> '' THEN\n         EXISTS (\n           SELECT FROM core.consumer_checkpoint c\n           WHERE (c.partition_no, c.consumer) = (input.partition_no, input.link_consumer)\n             AND (c.epoch, c.position) >= (p.epoch, p.position)\n         )\n         AND NOT EXISTS (\n           SELECT FROM semantic.merge_member m\n           WHERE (m.route, m.subject_id) = (input.route, input.subject_id) AND m.phase <> 'done'\n         )\n       ELSE false END AS \"anchorLinksCovered\"\nFROM semantic.subject AS subject\nCROSS JOIN input\nCROSS JOIN core.partition AS p\nLEFT JOIN LATERAL (\n  SELECT redirect_row.target\n  FROM semantic.redirect AS redirect_row\n  WHERE redirect_row.route = subject.route AND redirect_row.subject_id = subject.subject_id\n  ORDER BY redirect_row.sequence DESC\n  LIMIT 1\n) AS redirect ON true\nLEFT JOIN LATERAL (\n  SELECT revision_row.revision\n  FROM semantic.revision AS revision_row\n  WHERE revision_row.route = subject.route AND revision_row.subject_id = subject.subject_id\n  ORDER BY revision_row.revision DESC\n  LIMIT 1\n) AS latest ON true\nLEFT JOIN LATERAL (\n  SELECT base.digest, base.head, ext.digest AS extension_digest, ext.head AS extension_head\n  FROM LATERAL (\n    SELECT a.digest, a.head FROM semantic.definition_activation a\n    WHERE input.observe_global_heads AND subject.visibility = 'visible' AND a.route = 0\n    ORDER BY a.head DESC LIMIT 1\n  ) base\n  LEFT JOIN LATERAL (\n    SELECT h.digest, h.head FROM semantic.context_extension_head(\n      0, '00000000-0000-8000-8000-000000000000'::uuid\n    ) h LIMIT 1\n  ) ext ON true\n) AS heads ON true\nWHERE subject.route = input.route AND subject.subject_id = input.subject_id\n  AND p.partition_no = input.partition_no;";
export declare const raw: "WITH input AS NOT MATERIALIZED (\n  SELECT :route::integer AS route,\n         :subject_id::uuid AS subject_id,\n         :partition_no::integer AS partition_no,\n         :link_consumer::text AS link_consumer,\n         :observe_global_heads::boolean AS observe_global_heads\n)\nSELECT subject.visibility, subject.security_revision::text AS \"securityRevision\",\n       redirect.target::text AS redirect,\n       p.partition_no AS \"partitionNo\", p.epoch, p.position::text AS position,\n       latest.revision, heads.digest AS \"globalReleaseDigest\", heads.head AS \"globalReleaseHead\",\n       heads.extension_digest AS \"globalExtensionDigest\", heads.extension_head AS \"globalExtensionHead\",\n       CASE WHEN input.link_consumer <> '' THEN\n         EXISTS (\n           SELECT FROM core.consumer_checkpoint c\n           WHERE (c.partition_no, c.consumer) = (input.partition_no, input.link_consumer)\n             AND (c.epoch, c.position) >= (p.epoch, p.position)\n         )\n         AND NOT EXISTS (\n           SELECT FROM semantic.merge_member m\n           WHERE (m.route, m.subject_id) = (input.route, input.subject_id) AND m.phase <> 'done'\n         )\n       ELSE false END AS \"anchorLinksCovered\"\nFROM semantic.subject AS subject\nCROSS JOIN input\nCROSS JOIN core.partition AS p\nLEFT JOIN LATERAL (\n  SELECT redirect_row.target\n  FROM semantic.redirect AS redirect_row\n  WHERE redirect_row.route = subject.route AND redirect_row.subject_id = subject.subject_id\n  ORDER BY redirect_row.sequence DESC\n  LIMIT 1\n) AS redirect ON true\nLEFT JOIN LATERAL (\n  SELECT revision_row.revision\n  FROM semantic.revision AS revision_row\n  WHERE revision_row.route = subject.route AND revision_row.subject_id = subject.subject_id\n  ORDER BY revision_row.revision DESC\n  LIMIT 1\n) AS latest ON true\nLEFT JOIN LATERAL (\n  SELECT base.digest, base.head, ext.digest AS extension_digest, ext.head AS extension_head\n  FROM LATERAL (\n    SELECT a.digest, a.head FROM semantic.definition_activation a\n    WHERE input.observe_global_heads AND subject.visibility = 'visible' AND a.route = 0\n    ORDER BY a.head DESC LIMIT 1\n  ) base\n  LEFT JOIN LATERAL (\n    SELECT h.digest, h.head FROM semantic.context_extension_head(\n      0, '00000000-0000-8000-8000-000000000000'::uuid\n    ) h LIMIT 1\n  ) ext ON true\n) AS heads ON true\nWHERE subject.route = input.route AND subject.subject_id = input.subject_id\n  AND p.partition_no = input.partition_no;\n";
export declare const params: readonly ["route", "subject_id", "partition_no", "link_consumer", "observe_global_heads"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "visibility";
            decode(value: string): "visible" | "hidden" | "taken_down";
        }, {
            readonly name: "securityRevision";
            decode(value: string): string;
        }, {
            readonly name: "redirect";
            decode(value: string): string;
        }, {
            readonly name: "partitionNo";
            decode(value: string): Id<number, "core.partition.partition_no">;
        }, {
            readonly name: "epoch";
            decode(value: string): number;
        }, {
            readonly name: "position";
            decode(value: string): string;
        }, {
            readonly name: "revision";
            decode(value: string): number;
        }, {
            readonly name: "globalReleaseDigest";
            decode(value: string): string;
        }, {
            readonly name: "globalReleaseHead";
            decode(value: string): number;
        }, {
            readonly name: "globalExtensionDigest";
            decode(value: string): string;
        }, {
            readonly name: "globalExtensionHead";
            decode(value: string): number;
        }, {
            readonly name: "anchorLinksCovered";
            decode(value: string): boolean;
        }];
    };
}
/**
 * ```sql
 * WITH input AS NOT MATERIALIZED (
 *   SELECT :route::integer AS route,
 *          :subject_id::uuid AS subject_id,
 *          :partition_no::integer AS partition_no,
 *          :link_consumer::text AS link_consumer,
 *          :observe_global_heads::boolean AS observe_global_heads
 * )
 * SELECT subject.visibility, subject.security_revision::text AS "securityRevision",
 *        redirect.target::text AS redirect,
 *        p.partition_no AS "partitionNo", p.epoch, p.position::text AS position,
 *        latest.revision, heads.digest AS "globalReleaseDigest", heads.head AS "globalReleaseHead",
 *        heads.extension_digest AS "globalExtensionDigest", heads.extension_head AS "globalExtensionHead",
 *        CASE WHEN input.link_consumer <> '' THEN
 *          EXISTS (
 *            SELECT FROM core.consumer_checkpoint c
 *            WHERE (c.partition_no, c.consumer) = (input.partition_no, input.link_consumer)
 *              AND (c.epoch, c.position) >= (p.epoch, p.position)
 *          )
 *          AND NOT EXISTS (
 *            SELECT FROM semantic.merge_member m
 *            WHERE (m.route, m.subject_id) = (input.route, input.subject_id) AND m.phase <> 'done'
 *          )
 *        ELSE false END AS "anchorLinksCovered"
 * FROM semantic.subject AS subject
 * CROSS JOIN input
 * CROSS JOIN core.partition AS p
 * LEFT JOIN LATERAL (
 *   SELECT redirect_row.target
 *   FROM semantic.redirect AS redirect_row
 *   WHERE redirect_row.route = subject.route AND redirect_row.subject_id = subject.subject_id
 *   ORDER BY redirect_row.sequence DESC
 *   LIMIT 1
 * ) AS redirect ON true
 * LEFT JOIN LATERAL (
 *   SELECT revision_row.revision
 *   FROM semantic.revision AS revision_row
 *   WHERE revision_row.route = subject.route AND revision_row.subject_id = subject.subject_id
 *   ORDER BY revision_row.revision DESC
 *   LIMIT 1
 * ) AS latest ON true
 * LEFT JOIN LATERAL (
 *   SELECT base.digest, base.head, ext.digest AS extension_digest, ext.head AS extension_head
 *   FROM LATERAL (
 *     SELECT a.digest, a.head FROM semantic.definition_activation a
 *     WHERE input.observe_global_heads AND subject.visibility = 'visible' AND a.route = 0
 *     ORDER BY a.head DESC LIMIT 1
 *   ) base
 *   LEFT JOIN LATERAL (
 *     SELECT h.digest, h.head FROM semantic.context_extension_head(
 *       0, '00000000-0000-8000-8000-000000000000'::uuid
 *     ) h LIMIT 1
 *   ) ext ON true
 * ) AS heads ON true
 * WHERE subject.route = input.route AND subject.subject_id = input.subject_id
 *   AND p.partition_no = input.partition_no;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const readSubjectIdentity: Query<{
    route: number;
    subject_id: string;
    partition_no: number;
    link_consumer: string;
    observe_global_heads: boolean;
}, {
    visibility: "visible" | "hidden" | "taken_down";
    securityRevision: string;
    redirect: string | null;
    partitionNo: Id<number, "core.partition.partition_no">;
    epoch: number;
    position: string;
    revision: number | null;
    globalReleaseDigest: string | null;
    globalReleaseHead: number | null;
    globalExtensionDigest: string | null;
    globalExtensionHead: number | null;
    anchorLinksCovered: boolean;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * WITH input AS NOT MATERIALIZED (
     *   SELECT $1::integer AS route,
     *          $2::uuid AS subject_id,
     *          $3::integer AS partition_no,
     *          $4::text AS link_consumer,
     *          $5::boolean AS observe_global_heads
     * )
     * SELECT subject.visibility, subject.security_revision::text AS "securityRevision",
     *        redirect.target::text AS redirect,
     *        p.partition_no AS "partitionNo", p.epoch, p.position::text AS position,
     *        latest.revision, heads.digest AS "globalReleaseDigest", heads.head AS "globalReleaseHead",
     *        heads.extension_digest AS "globalExtensionDigest", heads.extension_head AS "globalExtensionHead",
     *        CASE WHEN input.link_consumer <> '' THEN
     *          EXISTS (
     *            SELECT FROM core.consumer_checkpoint c
     *            WHERE (c.partition_no, c.consumer) = (input.partition_no, input.link_consumer)
     *              AND (c.epoch, c.position) >= (p.epoch, p.position)
     *          )
     *          AND NOT EXISTS (
     *            SELECT FROM semantic.merge_member m
     *            WHERE (m.route, m.subject_id) = (input.route, input.subject_id) AND m.phase <> 'done'
     *          )
     *        ELSE false END AS "anchorLinksCovered"
     * FROM semantic.subject AS subject
     * CROSS JOIN input
     * CROSS JOIN core.partition AS p
     * LEFT JOIN LATERAL (
     *   SELECT redirect_row.target
     *   FROM semantic.redirect AS redirect_row
     *   WHERE redirect_row.route = subject.route AND redirect_row.subject_id = subject.subject_id
     *   ORDER BY redirect_row.sequence DESC
     *   LIMIT 1
     * ) AS redirect ON true
     * LEFT JOIN LATERAL (
     *   SELECT revision_row.revision
     *   FROM semantic.revision AS revision_row
     *   WHERE revision_row.route = subject.route AND revision_row.subject_id = subject.subject_id
     *   ORDER BY revision_row.revision DESC
     *   LIMIT 1
     * ) AS latest ON true
     * LEFT JOIN LATERAL (
     *   SELECT base.digest, base.head, ext.digest AS extension_digest, ext.head AS extension_head
     *   FROM LATERAL (
     *     SELECT a.digest, a.head FROM semantic.definition_activation a
     *     WHERE input.observe_global_heads AND subject.visibility = 'visible' AND a.route = 0
     *     ORDER BY a.head DESC LIMIT 1
     *   ) base
     *   LEFT JOIN LATERAL (
     *     SELECT h.digest, h.head FROM semantic.context_extension_head(
     *       0, '00000000-0000-8000-8000-000000000000'::uuid
     *     ) h LIMIT 1
     *   ) ext ON true
     * ) AS heads ON true
     * WHERE subject.route = input.route AND subject.subject_id = input.subject_id
     *   AND p.partition_no = input.partition_no;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default readSubjectIdentity;
