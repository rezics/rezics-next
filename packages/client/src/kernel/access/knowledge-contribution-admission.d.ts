import type { CommandTransaction } from '../command/command.ts';
/** Hold the revision's author and notebook owner against terminal deletion through commit. */
export declare function lockKnowledgeRevisionAccounts(tx: CommandTransaction, authorId: string, ownerId: string, notebookRoute: number): Promise<'active' | 'author_unavailable' | 'owner_unavailable'>;
