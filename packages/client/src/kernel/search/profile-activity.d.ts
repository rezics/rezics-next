import type { ReadContext } from '../content/model.ts';
import { type ContentReadDependencies } from '../content/reads.ts';
import type { AccessCheck } from '../request/access.ts';
export type ProfileActivityView = 'posts' | 'comments' | 'discussion';
export type ProfileActivitySearchInput = {
    accountId: string;
    handle: string;
    view: ProfileActivityView;
    text?: string;
    realmId?: string;
    limit?: number;
    cursor?: string;
};
export type ProfileActivityHit = {
    id: string;
    threadId: string;
    postId: string;
    revisionId: string;
    kind: 'post' | 'comment' | 'discussion';
    title: string | null;
    createdAt: string;
    placeId: string;
};
type ProfileActivityPage = {
    hits: ProfileActivityHit[];
    next: string | null;
};
export declare const PROFILE_ACTIVITY_OPERATION = "search.profile_contributions";
export declare const PROFILE_ACTIVITY_TEXT_LIMIT = 256;
export declare const PROFILE_ACTIVITY_PAGE_LIMIT = 20;
/** Search owns literal query admission, the disclosed window and its encrypted continuation. */
export declare function searchProfileActivity(dependencies: ContentReadDependencies, request: ReadContext, input: ProfileActivitySearchInput, authorize: AccessCheck): Promise<ProfileActivityPage>;
export {};
