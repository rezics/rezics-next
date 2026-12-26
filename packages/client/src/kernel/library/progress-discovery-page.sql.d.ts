import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    account_id: string;
    subject_id?: string | null;
    filter_kind: string;
    state_filter: string;
    mode_filter: string;
    profile_filter: string;
    after_started_at?: string | null;
    after_session_id?: string | null;
    has_cursor: boolean;
    limit: number;
};
export type Row = {
    route: number;
    id: string;
    accountId: string;
    subjectId: string;
    versionSubjectId: string | null;
    libraryProfilePin: Json;
    mode: string;
    unit: string;
    total: string | null;
    amount: string | null;
    additionalMeasures: Json;
    locator: string | null;
    position: string | null;
    completedUnitCount: number;
    state: string;
    revision: number;
    startedAt: string;
    completedAt: string | null;
    transactionId: string;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "WITH args AS NOT MATERIALIZED (\n  SELECT $1::integer AS route,\n         $2::uuid AS account_id,\n         $3::uuid AS subject_id,\n         $4::text AS filter_kind,\n         $5::text AS state_filter,\n         $6::text AS mode_filter,\n         $7::text AS profile_filter,\n         $8::timestamptz AS after_started_at,\n         $9::uuid AS after_session_id,\n         $10::boolean AS has_cursor,\n         $11::integer AS page_limit\n), candidates AS (\n  -- Select the rows directly from each bounded seek. Joining a second time\n  -- by key can cause a full scan of the owner's private session history.\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'owner' AND subject_id IS NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired'\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'subject' AND subject_id IS NOT NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.subject_id = selected.subject_id\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'state' AND subject_id IS NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.state = selected.state_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'mode' AND subject_id IS NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.mode = selected.mode_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'profile' AND subject_id IS NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired'\n        AND session.library_profile_pin ->> 'profileId' = selected.profile_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'subject_state' AND subject_id IS NOT NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.subject_id = selected.subject_id\n        AND session.state = selected.state_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'subject_mode' AND subject_id IS NOT NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.subject_id = selected.subject_id\n        AND session.mode = selected.mode_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'subject_profile' AND subject_id IS NOT NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.subject_id = selected.subject_id\n        AND session.library_profile_pin ->> 'profileId' = selected.profile_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n)\nSELECT session.route,\n       session.session_id AS id,\n       session.account_id AS \"accountId\",\n       session.subject_id AS \"subjectId\",\n       session.version_subject_id AS \"versionSubjectId\",\n       session.library_profile_pin AS \"libraryProfilePin\",\n       session.mode,\n       session.unit,\n       session.total::text AS total,\n       session.amount::text AS amount,\n       session.additional_measures AS \"additionalMeasures\",\n       session.locator,\n       session.position::text AS position,\n       session.completed_unit_count AS \"completedUnitCount\",\n       session.state,\n       session.revision,\n       session.started_at::text AS \"startedAt\",\n       session.completed_at::text AS \"completedAt\",\n       session.transaction_id AS \"transactionId\"\nFROM candidates AS session\nORDER BY session.started_at DESC, session.session_id\nLIMIT (SELECT page_limit FROM args);";
export declare const raw: "WITH args AS NOT MATERIALIZED (\n  SELECT :route::integer AS route,\n         :account_id::uuid AS account_id,\n         :subject_id::nullable(uuid) AS subject_id,\n         :filter_kind::text AS filter_kind,\n         :state_filter::text AS state_filter,\n         :mode_filter::text AS mode_filter,\n         :profile_filter::text AS profile_filter,\n         :after_started_at::nullable(timestamptz) AS after_started_at,\n         :after_session_id::nullable(uuid) AS after_session_id,\n         :has_cursor::boolean AS has_cursor,\n         :limit::integer AS page_limit\n), candidates AS (\n  -- Select the rows directly from each bounded seek. Joining a second time\n  -- by key can cause a full scan of the owner's private session history.\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'owner' AND subject_id IS NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired'\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'subject' AND subject_id IS NOT NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.subject_id = selected.subject_id\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'state' AND subject_id IS NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.state = selected.state_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'mode' AND subject_id IS NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.mode = selected.mode_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'profile' AND subject_id IS NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired'\n        AND session.library_profile_pin ->> 'profileId' = selected.profile_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'subject_state' AND subject_id IS NOT NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.subject_id = selected.subject_id\n        AND session.state = selected.state_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'subject_mode' AND subject_id IS NOT NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.subject_id = selected.subject_id\n        AND session.mode = selected.mode_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n  UNION ALL\n  (\n    SELECT page.*\n    FROM (SELECT * FROM args WHERE filter_kind = 'subject_profile' AND subject_id IS NOT NULL) AS selected\n    CROSS JOIN LATERAL (\n      SELECT session.*\n      FROM library.progress_session AS session\n      WHERE session.route = selected.route AND session.account_id = selected.account_id\n        AND session.state <> 'retired' AND session.subject_id = selected.subject_id\n        AND session.library_profile_pin ->> 'profileId' = selected.profile_filter\n        AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at\n          OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))\n      ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)\n    ) AS page\n  )\n)\nSELECT session.route,\n       session.session_id AS id,\n       session.account_id AS \"accountId\",\n       session.subject_id AS \"subjectId\",\n       session.version_subject_id AS \"versionSubjectId\",\n       session.library_profile_pin AS \"libraryProfilePin\",\n       session.mode,\n       session.unit,\n       session.total::text AS total,\n       session.amount::text AS amount,\n       session.additional_measures AS \"additionalMeasures\",\n       session.locator,\n       session.position::text AS position,\n       session.completed_unit_count AS \"completedUnitCount\",\n       session.state,\n       session.revision,\n       session.started_at::text AS \"startedAt\",\n       session.completed_at::text AS \"completedAt\",\n       session.transaction_id AS \"transactionId\"\nFROM candidates AS session\nORDER BY session.started_at DESC, session.session_id\nLIMIT (SELECT page_limit FROM args);\n";
export declare const params: readonly ["route", "account_id", "subject_id", "filter_kind", "state_filter", "mode_filter", "profile_filter", "after_started_at", "after_session_id", "has_cursor", "limit"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "route";
            decode(value: string): number;
        }, {
            readonly name: "id";
            decode(value: string): string;
        }, {
            readonly name: "accountId";
            decode(value: string): string;
        }, {
            readonly name: "subjectId";
            decode(value: string): string;
        }, {
            readonly name: "versionSubjectId";
            decode(value: string): string;
        }, {
            readonly name: "libraryProfilePin";
            decode(value: string): Json;
        }, {
            readonly name: "mode";
            decode(value: string): string;
        }, {
            readonly name: "unit";
            decode(value: string): string;
        }, {
            readonly name: "total";
            decode(value: string): string;
        }, {
            readonly name: "amount";
            decode(value: string): string;
        }, {
            readonly name: "additionalMeasures";
            decode(value: string): Json;
        }, {
            readonly name: "locator";
            decode(value: string): string;
        }, {
            readonly name: "position";
            decode(value: string): string;
        }, {
            readonly name: "completedUnitCount";
            decode(value: string): number;
        }, {
            readonly name: "state";
            decode(value: string): string;
        }, {
            readonly name: "revision";
            decode(value: string): number;
        }, {
            readonly name: "startedAt";
            decode(value: string): string;
        }, {
            readonly name: "completedAt";
            decode(value: string): string;
        }, {
            readonly name: "transactionId";
            decode(value: string): string;
        }];
    };
}
/**
 * ```sql
 * WITH args AS NOT MATERIALIZED (
 *   SELECT :route::integer AS route,
 *          :account_id::uuid AS account_id,
 *          :subject_id::nullable(uuid) AS subject_id,
 *          :filter_kind::text AS filter_kind,
 *          :state_filter::text AS state_filter,
 *          :mode_filter::text AS mode_filter,
 *          :profile_filter::text AS profile_filter,
 *          :after_started_at::nullable(timestamptz) AS after_started_at,
 *          :after_session_id::nullable(uuid) AS after_session_id,
 *          :has_cursor::boolean AS has_cursor,
 *          :limit::integer AS page_limit
 * ), candidates AS (
 *   -- Select the rows directly from each bounded seek. Joining a second time
 *   -- by key can cause a full scan of the owner's private session history.
 *   (
 *     SELECT page.*
 *     FROM (SELECT * FROM args WHERE filter_kind = 'owner' AND subject_id IS NULL) AS selected
 *     CROSS JOIN LATERAL (
 *       SELECT session.*
 *       FROM library.progress_session AS session
 *       WHERE session.route = selected.route AND session.account_id = selected.account_id
 *         AND session.state <> 'retired'
 *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
 *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
 *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
 *     ) AS page
 *   )
 *   UNION ALL
 *   (
 *     SELECT page.*
 *     FROM (SELECT * FROM args WHERE filter_kind = 'subject' AND subject_id IS NOT NULL) AS selected
 *     CROSS JOIN LATERAL (
 *       SELECT session.*
 *       FROM library.progress_session AS session
 *       WHERE session.route = selected.route AND session.account_id = selected.account_id
 *         AND session.state <> 'retired' AND session.subject_id = selected.subject_id
 *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
 *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
 *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
 *     ) AS page
 *   )
 *   UNION ALL
 *   (
 *     SELECT page.*
 *     FROM (SELECT * FROM args WHERE filter_kind = 'state' AND subject_id IS NULL) AS selected
 *     CROSS JOIN LATERAL (
 *       SELECT session.*
 *       FROM library.progress_session AS session
 *       WHERE session.route = selected.route AND session.account_id = selected.account_id
 *         AND session.state <> 'retired' AND session.state = selected.state_filter
 *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
 *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
 *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
 *     ) AS page
 *   )
 *   UNION ALL
 *   (
 *     SELECT page.*
 *     FROM (SELECT * FROM args WHERE filter_kind = 'mode' AND subject_id IS NULL) AS selected
 *     CROSS JOIN LATERAL (
 *       SELECT session.*
 *       FROM library.progress_session AS session
 *       WHERE session.route = selected.route AND session.account_id = selected.account_id
 *         AND session.state <> 'retired' AND session.mode = selected.mode_filter
 *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
 *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
 *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
 *     ) AS page
 *   )
 *   UNION ALL
 *   (
 *     SELECT page.*
 *     FROM (SELECT * FROM args WHERE filter_kind = 'profile' AND subject_id IS NULL) AS selected
 *     CROSS JOIN LATERAL (
 *       SELECT session.*
 *       FROM library.progress_session AS session
 *       WHERE session.route = selected.route AND session.account_id = selected.account_id
 *         AND session.state <> 'retired'
 *         AND session.library_profile_pin ->> 'profileId' = selected.profile_filter
 *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
 *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
 *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
 *     ) AS page
 *   )
 *   UNION ALL
 *   (
 *     SELECT page.*
 *     FROM (SELECT * FROM args WHERE filter_kind = 'subject_state' AND subject_id IS NOT NULL) AS selected
 *     CROSS JOIN LATERAL (
 *       SELECT session.*
 *       FROM library.progress_session AS session
 *       WHERE session.route = selected.route AND session.account_id = selected.account_id
 *         AND session.state <> 'retired' AND session.subject_id = selected.subject_id
 *         AND session.state = selected.state_filter
 *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
 *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
 *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
 *     ) AS page
 *   )
 *   UNION ALL
 *   (
 *     SELECT page.*
 *     FROM (SELECT * FROM args WHERE filter_kind = 'subject_mode' AND subject_id IS NOT NULL) AS selected
 *     CROSS JOIN LATERAL (
 *       SELECT session.*
 *       FROM library.progress_session AS session
 *       WHERE session.route = selected.route AND session.account_id = selected.account_id
 *         AND session.state <> 'retired' AND session.subject_id = selected.subject_id
 *         AND session.mode = selected.mode_filter
 *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
 *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
 *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
 *     ) AS page
 *   )
 *   UNION ALL
 *   (
 *     SELECT page.*
 *     FROM (SELECT * FROM args WHERE filter_kind = 'subject_profile' AND subject_id IS NOT NULL) AS selected
 *     CROSS JOIN LATERAL (
 *       SELECT session.*
 *       FROM library.progress_session AS session
 *       WHERE session.route = selected.route AND session.account_id = selected.account_id
 *         AND session.state <> 'retired' AND session.subject_id = selected.subject_id
 *         AND session.library_profile_pin ->> 'profileId' = selected.profile_filter
 *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
 *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
 *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
 *     ) AS page
 *   )
 * )
 * SELECT session.route,
 *        session.session_id AS id,
 *        session.account_id AS "accountId",
 *        session.subject_id AS "subjectId",
 *        session.version_subject_id AS "versionSubjectId",
 *        session.library_profile_pin AS "libraryProfilePin",
 *        session.mode,
 *        session.unit,
 *        session.total::text AS total,
 *        session.amount::text AS amount,
 *        session.additional_measures AS "additionalMeasures",
 *        session.locator,
 *        session.position::text AS position,
 *        session.completed_unit_count AS "completedUnitCount",
 *        session.state,
 *        session.revision,
 *        session.started_at::text AS "startedAt",
 *        session.completed_at::text AS "completedAt",
 *        session.transaction_id AS "transactionId"
 * FROM candidates AS session
 * ORDER BY session.started_at DESC, session.session_id
 * LIMIT (SELECT page_limit FROM args);
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const progressDiscoveryPage: Query<{
    route: number;
    account_id: string;
    subject_id?: string | null;
    filter_kind: string;
    state_filter: string;
    mode_filter: string;
    profile_filter: string;
    after_started_at?: string | null;
    after_session_id?: string | null;
    has_cursor: boolean;
    limit: number;
}, {
    route: number;
    id: string;
    accountId: string;
    subjectId: string;
    versionSubjectId: string | null;
    libraryProfilePin: Json;
    mode: string;
    unit: string;
    total: string | null;
    amount: string | null;
    additionalMeasures: Json;
    locator: string | null;
    position: string | null;
    completedUnitCount: number;
    state: string;
    revision: number;
    startedAt: string;
    completedAt: string | null;
    transactionId: string;
}, "many", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * WITH args AS NOT MATERIALIZED (
     *   SELECT $1::integer AS route,
     *          $2::uuid AS account_id,
     *          $3::uuid AS subject_id,
     *          $4::text AS filter_kind,
     *          $5::text AS state_filter,
     *          $6::text AS mode_filter,
     *          $7::text AS profile_filter,
     *          $8::timestamptz AS after_started_at,
     *          $9::uuid AS after_session_id,
     *          $10::boolean AS has_cursor,
     *          $11::integer AS page_limit
     * ), candidates AS (
     *   -- Select the rows directly from each bounded seek. Joining a second time
     *   -- by key can cause a full scan of the owner's private session history.
     *   (
     *     SELECT page.*
     *     FROM (SELECT * FROM args WHERE filter_kind = 'owner' AND subject_id IS NULL) AS selected
     *     CROSS JOIN LATERAL (
     *       SELECT session.*
     *       FROM library.progress_session AS session
     *       WHERE session.route = selected.route AND session.account_id = selected.account_id
     *         AND session.state <> 'retired'
     *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
     *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
     *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
     *     ) AS page
     *   )
     *   UNION ALL
     *   (
     *     SELECT page.*
     *     FROM (SELECT * FROM args WHERE filter_kind = 'subject' AND subject_id IS NOT NULL) AS selected
     *     CROSS JOIN LATERAL (
     *       SELECT session.*
     *       FROM library.progress_session AS session
     *       WHERE session.route = selected.route AND session.account_id = selected.account_id
     *         AND session.state <> 'retired' AND session.subject_id = selected.subject_id
     *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
     *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
     *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
     *     ) AS page
     *   )
     *   UNION ALL
     *   (
     *     SELECT page.*
     *     FROM (SELECT * FROM args WHERE filter_kind = 'state' AND subject_id IS NULL) AS selected
     *     CROSS JOIN LATERAL (
     *       SELECT session.*
     *       FROM library.progress_session AS session
     *       WHERE session.route = selected.route AND session.account_id = selected.account_id
     *         AND session.state <> 'retired' AND session.state = selected.state_filter
     *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
     *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
     *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
     *     ) AS page
     *   )
     *   UNION ALL
     *   (
     *     SELECT page.*
     *     FROM (SELECT * FROM args WHERE filter_kind = 'mode' AND subject_id IS NULL) AS selected
     *     CROSS JOIN LATERAL (
     *       SELECT session.*
     *       FROM library.progress_session AS session
     *       WHERE session.route = selected.route AND session.account_id = selected.account_id
     *         AND session.state <> 'retired' AND session.mode = selected.mode_filter
     *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
     *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
     *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
     *     ) AS page
     *   )
     *   UNION ALL
     *   (
     *     SELECT page.*
     *     FROM (SELECT * FROM args WHERE filter_kind = 'profile' AND subject_id IS NULL) AS selected
     *     CROSS JOIN LATERAL (
     *       SELECT session.*
     *       FROM library.progress_session AS session
     *       WHERE session.route = selected.route AND session.account_id = selected.account_id
     *         AND session.state <> 'retired'
     *         AND session.library_profile_pin ->> 'profileId' = selected.profile_filter
     *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
     *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
     *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
     *     ) AS page
     *   )
     *   UNION ALL
     *   (
     *     SELECT page.*
     *     FROM (SELECT * FROM args WHERE filter_kind = 'subject_state' AND subject_id IS NOT NULL) AS selected
     *     CROSS JOIN LATERAL (
     *       SELECT session.*
     *       FROM library.progress_session AS session
     *       WHERE session.route = selected.route AND session.account_id = selected.account_id
     *         AND session.state <> 'retired' AND session.subject_id = selected.subject_id
     *         AND session.state = selected.state_filter
     *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
     *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
     *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
     *     ) AS page
     *   )
     *   UNION ALL
     *   (
     *     SELECT page.*
     *     FROM (SELECT * FROM args WHERE filter_kind = 'subject_mode' AND subject_id IS NOT NULL) AS selected
     *     CROSS JOIN LATERAL (
     *       SELECT session.*
     *       FROM library.progress_session AS session
     *       WHERE session.route = selected.route AND session.account_id = selected.account_id
     *         AND session.state <> 'retired' AND session.subject_id = selected.subject_id
     *         AND session.mode = selected.mode_filter
     *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
     *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
     *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
     *     ) AS page
     *   )
     *   UNION ALL
     *   (
     *     SELECT page.*
     *     FROM (SELECT * FROM args WHERE filter_kind = 'subject_profile' AND subject_id IS NOT NULL) AS selected
     *     CROSS JOIN LATERAL (
     *       SELECT session.*
     *       FROM library.progress_session AS session
     *       WHERE session.route = selected.route AND session.account_id = selected.account_id
     *         AND session.state <> 'retired' AND session.subject_id = selected.subject_id
     *         AND session.library_profile_pin ->> 'profileId' = selected.profile_filter
     *         AND (NOT selected.has_cursor OR session.started_at < selected.after_started_at
     *           OR (session.started_at = selected.after_started_at AND session.session_id > selected.after_session_id))
     *       ORDER BY session.started_at DESC, session.session_id LIMIT (SELECT page_limit FROM args)
     *     ) AS page
     *   )
     * )
     * SELECT session.route,
     *        session.session_id AS id,
     *        session.account_id AS "accountId",
     *        session.subject_id AS "subjectId",
     *        session.version_subject_id AS "versionSubjectId",
     *        session.library_profile_pin AS "libraryProfilePin",
     *        session.mode,
     *        session.unit,
     *        session.total::text AS total,
     *        session.amount::text AS amount,
     *        session.additional_measures AS "additionalMeasures",
     *        session.locator,
     *        session.position::text AS position,
     *        session.completed_unit_count AS "completedUnitCount",
     *        session.state,
     *        session.revision,
     *        session.started_at::text AS "startedAt",
     *        session.completed_at::text AS "completedAt",
     *        session.transaction_id AS "transactionId"
     * FROM candidates AS session
     * ORDER BY session.started_at DESC, session.session_id
     * LIMIT (SELECT page_limit FROM args);
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default progressDiscoveryPage;
