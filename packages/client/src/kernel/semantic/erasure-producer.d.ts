import type { Pool } from 'pg';
import { type CommandCallback, type CommandResult, type CommandTransaction, type LegacyCommandOptions } from '../command/command.ts';
import { type IdentityJobRef } from './identity-adapters/identity-epoch-contract.ts';
export { SEMANTIC_RECEIVING_ERASURE_STORES } from './account-erasure-stores.ts';
/** Explicit account input of a native platform producer, in the producer's own home/transaction.
 * No account registry or business payload is copied. Deferred source hooks attach exact record ordinals.
 */
export declare function recordSemanticProducerRole(tx: CommandTransaction, transactionId: string, accountId: string, role: 'subject' | 'operator'): Promise<void>;
/** Enroll the creator and fence of a revision that this command actually wrote. */
export declare function enrollRevisionErasureSource(tx: CommandTransaction, route: number, subject: string, revision: number, requireSubjectBirth: boolean, birthReceipt?: string, opening?: boolean): Promise<boolean>;
export type SemanticCopyRole = {
    account_id: string;
    role: string;
};
export declare const exposeSemanticOriginSql = "SELECT set_config('semantic.erasure_native_transaction',$1,true)";
export declare const bindSemanticProducerRolesSql = "INSERT INTO semantic.erasure_source_role(partition_no,transaction_id,account_id,role)\n      SELECT $1,$2,account_id,role FROM unnest($3::uuid[],$4::text[]) AS input(account_id,role) ON CONFLICT DO NOTHING";
export declare const identityErasureRolesSql = "SELECT l.account_id::text,l.role FROM semantic.identity_epoch_job j\n     JOIN semantic.erasure_locator l\n       ON l.partition_no=j.partition_no AND l.store='identity_epoch_job' AND l.record_key=j.erasure_key\n     WHERE j.partition_no=$1 AND j.job_id=$2 ORDER BY l.account_id,l.role LIMIT 9";
export declare const identityErasureRolePairSql = "SELECT l.account_id::text,l.role FROM semantic.identity_epoch_job j\n     JOIN semantic.erasure_locator l\n       ON l.partition_no=j.partition_no AND l.store='identity_epoch_job' AND l.record_key=j.erasure_key\n     WHERE j.partition_no=$1 AND j.job_id=$2 ORDER BY l.account_id,l.role LIMIT 2";
/** Bounded real job-home provenance, loaded before a receiving-home command is opened. */
export declare function identityErasureRoles(pool: import('pg').Pool, jobId: string, options?: Readonly<{
    preferSingleRole: boolean;
}>): Promise<SemanticCopyRole[]>;
type ProducerRoleOptions = Readonly<{
    exposeCaptureOrigin: boolean;
}>;
/** A Source owner with a deferred write can run this binding first inside
 * that callback. It belongs to this one executor transaction. */
export declare function semanticProducerRoleBinding(tx: CommandTransaction, roles: readonly SemanticCopyRole[], options?: ProducerRoleOptions): CommandCallback;
/** Bind roles to this source transaction. Other captures can also inherit them through the native origin. */
export declare function bindSemanticProducerRoles(tx: CommandTransaction, roles: readonly SemanticCopyRole[], options?: ProducerRoleOptions): void;
/** Fixed Search steps on the job home inherit the admission's provenance. Foreign steps
 * carry the job roles on their own source transaction. Both still bind roles for native records.
 */
export declare function bindSearchIdentityJobRoles(tx: CommandTransaction, job: IdentityJobRef, roles: readonly SemanticCopyRole[]): void;
/** Bind a Source receipt to this executor's real fence. A deferred native constraint
 * checks the same-transaction write basis after the executor appends its commit.
 */
export declare function recordSemanticSourceCommit(tx: CommandTransaction, transactionId: string): Promise<void>;
/** Fence newly received copies under their own transaction, leaving inherited origins intact. */
export declare function runSemanticCopyCommand<T>(pool: Pool, options: Pick<LegacyCommandOptions, 'partition' | 'clock'> & {
    clientId: string;
    roleSources?: readonly {
        subjectId: string;
        candidateId: string;
    }[];
    claim?: {
        acquire: (tx: CommandTransaction, transactionId: string) => Promise<boolean>;
        replay: T;
    };
}, body: (tx: CommandTransaction, transactionId: string, roles: SemanticCopyRole[][]) => Promise<CommandResult<T>>): Promise<import("../command/command.ts").CommandOutcome<T>>;
/** The owner's native row version, independent of both partition position and identity epoch. */
/** A first-version member shares its immutable owner's transaction, but
 * has its own role address. Both are needed to prove native presence. */
export declare function readSourceMemberVersion(tx: CommandTransaction, key: string, owner: string | null): Promise<string | null>;
/** Recheck real payload and minimizer custody in the actual same-home command. Missing
 * payload is accepted only with its real native removal receipt, never by absence alone.
 */
export declare function readSemanticSourceDisposition(tx: CommandTransaction, store: string, key: string, owner?: string | null): Promise<'removed' | 'retained-nonpersonal' | null>;
/** Persist only after the owner's real minimizer has run in this same source command. */
export declare function recordSemanticSourceDisposition(tx: CommandTransaction, store: string, recordKey: string, disposition: 'removed' | 'retained-nonpersonal', owner?: string | null): void;
