import { type CommandTransaction } from '../command/command.ts';
import type { Access, AccessClient, AccessContext, Actor, Resource } from '../request/access.ts';
export type KnowledgeCollaboratorRole = 'reader' | 'editor';
export type KnowledgeCollaboratorSubject = Readonly<{
    kind: 'account';
    id: string;
}> | Readonly<{
    kind: 'realm';
    id: string;
    role: 'member';
}>;
export declare function isActiveKnowledgeAccount(client: AccessClient, route: number, accountId: string): Promise<boolean>;
/** Attaching a Realm requires the caller's current Realm management authority. */
export declare function prepareKnowledgeCollaboratorRecipient(access: Access, actor: Actor, subject: KnowledgeCollaboratorSubject, context: AccessContext): Promise<(client: AccessClient, time: Parameters<import("./check.ts").AccessCheck>[1]) => Promise<boolean>>;
/** List only the current direct and Realm-member notebook roles. */
export declare function readKnowledgeCollaborationRolePage(client: AccessClient, resource: Resource, at: string, after: string, limit: number): Promise<{
    key: string;
    subject: {
        kind: "account";
        id: string;
        role?: never;
    } | {
        kind: "realm";
        id: string;
        role: "member";
    };
    role: KnowledgeCollaboratorRole;
}[]>;
/** The Content owner holds the existing notebook lock and account-update authority on this command. */
export declare function replaceKnowledgeCollaborationRole(tx: CommandTransaction, resource: Resource, recipient: KnowledgeCollaboratorSubject, role: KnowledgeCollaboratorRole | null): Promise<boolean>;
/** Account erasure already fenced the notebook. Remove its grant rows within the caller's page budget. */
export declare function purgeKnowledgeCollaborationRoles(tx: CommandTransaction, resource: Resource, limit: number): Promise<number>;
