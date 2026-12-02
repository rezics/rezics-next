import type { KnowledgeCollaboratorRole, KnowledgeCollaboratorSubject } from '../access/content-adapter.ts';
import { type CommandAuthorization } from '../command/command.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { type KnowledgeCommandContext, type KnowledgeDependencies, type KnowledgePageInput } from './knowledge-model.ts';
export type { KnowledgeCollaboratorRole, KnowledgeCollaboratorSubject };
type CollaborationAction = 'knowledge_notebook:read' | 'knowledge_notebook:revise';
export declare function knowledgeCollaborationCheck(deps: KnowledgeDependencies, actor: Actor, notebookId: string, action: CollaborationAction, deadline: number): Promise<AccessCheck>;
export declare function knowledgeCollaborationWriteAuthorization(deps: KnowledgeDependencies, actor: Actor, notebookId: string, context: KnowledgeCommandContext): Promise<CommandAuthorization>;
export declare function readKnowledgeCollaborators(deps: KnowledgeDependencies, actor: Actor, accountId: string, notebookId: string, deadline: number, query?: KnowledgePageInput): Promise<{
    value: {
        collaborators: {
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
        }[];
        next: string | null;
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
export declare function setKnowledgeCollaborator(deps: KnowledgeDependencies, actor: Actor, accountId: string, notebookId: string, subject: KnowledgeCollaboratorSubject, role: KnowledgeCollaboratorRole | null, context: KnowledgeCommandContext): Promise<import("../command/command.ts").CommandOutcome<{
    role: KnowledgeCollaboratorRole | null;
}>>;
