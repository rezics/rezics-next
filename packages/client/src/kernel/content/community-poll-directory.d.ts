import { type ContentBoardDependencies } from './boards.ts';
import type { ReadContext } from './model.ts';
export declare const COMMUNITY_POLL_DIRECTORY_GATE = "community_poll_directory";
export declare const COMMUNITY_POLL_DIRECTORY_ACTION = "realm:read";
export declare const COMMUNITY_POLL_DIRECTORY_LIMIT = 20;
export type CommunityPollDirectoryState = 'open' | 'closed';
type DirectoryInput = {
    status?: CommunityPollDirectoryState;
    limit?: number;
    cursor?: string;
};
export declare function listRealmCommunityPolls(deps: ContentBoardDependencies, realmId: string, context: ReadContext, input: DirectoryInput): Promise<{
    anchor: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>;
    value: {
        items: {
            threadId: string;
            boardId: string;
            title: string | null;
            question: string;
            state: CommunityPollDirectoryState;
            closesAt: string | null;
        }[];
        next: string | null;
    };
}>;
export {};
