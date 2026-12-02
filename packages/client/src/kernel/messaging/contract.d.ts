export declare const MESSAGING_GATE = "messaging";
export declare const MESSAGING_MEMBER_LIMIT = 32;
export declare const MESSAGING_RETENTION_PAGE = 64;
export declare const MESSAGING_INBOX_PAGE = 20;
export declare const MESSAGING_HISTORY_PAGE = 50;
export declare const MESSAGING_BODY_LIMIT = 4000;
export declare const MESSAGING_TITLE_LIMIT = 120;
export type Membership = 'active' | 'invited';
export type Message = Readonly<{
    id: string;
    senderAccountId: string | null;
    body: string | null;
    createdAt: string | null;
}>;
export type MessagingSignal = Readonly<{
    kind: 'message';
    conversationId: string;
    messageId: string;
}> | Readonly<{
    kind: 'read';
    conversationId: string;
    accountId: string;
}> | Readonly<{
    kind: 'conversations';
    conversationIds: readonly string[];
    departedAccountIds?: readonly string[];
    excludedAccountId?: string;
}>;
export type MessagingMember = Readonly<{
    accountId: string;
    membership: Membership;
    membershipId: string;
}>;
export type MessagingProblem = 'not_found' | 'invalid_cursor' | 'invalid_request' | 'conflict' | 'forbidden';
export declare class MessagingError extends Error {
    readonly code: MessagingProblem;
    constructor(code: MessagingProblem);
}
export declare function requireMessagingText(value: string, maximum: number): string;
