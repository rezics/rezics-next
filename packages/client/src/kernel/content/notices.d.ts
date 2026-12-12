import type { Pool, PoolClient } from 'pg';
import { type KernelClock } from '../clock.ts';
import { type GeoNoticeContext } from './geo-notice-contract.ts';
export type { GeoNoticeContext } from './geo-notice-contract.ts';
export declare const NOTICE_WRITE_LIMIT = 100;
export declare const NOTICE_PAGE_SIZE = 1000;
export declare const NOTICE_RETENTION_DAYS = 180;
export declare const NOTICE_RETENTION_MS: number;
declare const NOTICE_KINDS: readonly ['reply', 'mention', 'thread_watch', 'publication_activity', 'geo_subscription', 'moderation_decision'];
export type NoticeKind = (typeof NOTICE_KINDS)[number];
type OptionalNoticeKind = Exclude<NoticeKind, 'moderation_decision'>;
export type NoticeInput = Readonly<{
    recipientId: string;
    noticeId: string;
    kind: NoticeKind;
    actorId: string | null;
    threadId: string | null;
    postId: string | null;
    decisionId: string | null;
    reportId: string | null;
    sourceId: string;
    createdAt: Date;
    context?: GeoNoticeContext;
}>;
type QueryClient = Pick<Pool | PoolClient, 'query'>;
/** Hold the recipient partition stable through the notice write, including concurrent erasure. */
export declare function withWritableNoticeRoute<T>(pool: Pool, route: number, action: (client: Pick<PoolClient, 'query'>) => Promise<T>, deadline?: number): Promise<T>;
/** Insert at most 100 notices with one statement per recipient partition. */
export declare function writeNotices(client: QueryClient, notices: readonly NoticeInput[]): Promise<number>;
type NoticeWatch = Readonly<{
    watchId: string;
} & ({
    threadId: string;
    publishedAt: Date;
} | {
    boardId: string;
    publishedAt: string;
})>;
type RecipientNoticeGuard = (client: Pick<PoolClient, 'query'>) => Promise<boolean>;
export declare function finalizeOptionalNotice(pool: Pool, notice: NoticeInput & {
    kind: Exclude<OptionalNoticeKind, 'geo_subscription'>;
}, readable: boolean, deadline: number, clock?: KernelClock, watch?: NoticeWatch): Promise<void>;
/** Geo owns the immutable transition and checks its current enrollment at the recipient commit. */
export declare function finalizeGeoNotice(pool: Pool, { readable, ...notice }: Pick<NoticeInput, 'recipientId' | 'noticeId' | 'sourceId' | 'createdAt'> & {
    readable: boolean;
    context: GeoNoticeContext;
}, deadline: number, guard: RecipientNoticeGuard, clock?: KernelClock): Promise<void>;
/** Delete one index-seek page of expired notices. The cutoff is exclusive. */
export declare function deleteExpiredNoticesPage(pool: Pool, route: number, cutoff: Date): Promise<number>;
export declare function lockReportNoticeRecipient(client: QueryClient, recipientId: string): Promise<void>;
/** Delete one recipient-index page for the account being erased. */
export declare function deleteAccountNoticePage(pool: Pool, accountId: string): Promise<number>;
/** Remove the account's single inbox position marker after its notices are deleted. */
export declare function deleteAccountNoticeSeen(pool: Pool, accountId: string): Promise<number>;
export type NoticeErasureCursor = string;
/** Delete one bounded recipient-index page and retain a real keyset cursor for all remaining work. */
export declare function eraseAccountNoticesPage(deps: {
    pool: Pool;
}, accountId: string, after: NoticeErasureCursor | null): Promise<{
    next: NoticeErasureCursor | null;
    found: number;
    pending: number;
}>;
