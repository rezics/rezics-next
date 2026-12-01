import type { CommandTransaction } from '../command/command.ts';
type CommunityPollChoice = Readonly<{
    kind: 'text';
    label: string;
} | {
    kind: 'subject';
    subjectId: string;
}>;
export type CommunityPollInput = Readonly<{
    question: string;
    options: readonly CommunityPollChoice[];
    closesAt?: string | null;
}>;
export type CommunityPollBallot = Readonly<{
    optionId: string | null;
    revision: number;
}>;
export type CommunityPollOption = CommunityPollChoice & Readonly<{
    id: string;
    count: number;
}>;
export type CommunityPoll = Readonly<{
    question: string;
    closesAt: string | null;
    closedAt: string | null;
    options: readonly CommunityPollOption[];
    ballot: CommunityPollBallot | null;
}>;
export type CommunityPollBallotMutation = (CommunityPollBallot & Readonly<{
    state: 'changed' | 'unchanged';
}>) | Readonly<{
    state: 'missing' | 'closed' | 'stale' | 'invalid-option';
}>;
export declare function insertCommunityPoll(client: CommandTransaction, route: number, threadId: string, input: CommunityPollInput): Promise<void>;
export declare function readCommunityPoll(client: CommandTransaction, route: number, threadId: string, accountId: string | null): Promise<CommunityPoll | null>;
export declare function closeCommunityPoll(client: CommandTransaction, route: number, threadId: string, at: string | Date): Promise<'changed' | 'unchanged' | 'missing'>;
export declare function setCommunityPollBallot(client: CommandTransaction, route: number, threadId: string, accountId: string, expectedRevision: number, optionId: string | null, at: string | Date): Promise<CommunityPollBallotMutation>;
export declare function eraseCommunityPollBallot(client: CommandTransaction, route: number, threadId: string, accountId: string): Promise<boolean>;
export {};
