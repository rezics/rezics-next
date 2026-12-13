import type { AccessClient } from '../request/access.ts';
export declare function isDiscussionReadSnapshot(client: AccessClient): boolean;
export declare function withDiscussionDecision<T>(client: AccessClient, deadline: number, decide: (bounded: AccessClient) => Promise<T>): Promise<T>;
export declare function withDiscussionReadSnapshot<T>(client: AccessClient, read: () => Promise<T>): Promise<T>;
