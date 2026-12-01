import { type AuthoritativeTime } from '../command/command.ts';
import type { Access, AccessClient, AccessContext, AccountActor } from '../request/access.ts';
import type { GrantSubject } from './grant-subject.ts';
export type ActionGrantMembership = Readonly<{
    accountId: string;
    subject: Extract<GrantSubject, {
        kind: 'organization' | 'realm';
    }>;
    member: boolean;
    valid: string;
}>;
export type ActionGrantOperandFacts = Readonly<{
    time: AuthoritativeTime;
    principalId: string | null;
    assignmentValid: string | null;
    memberships: readonly ActionGrantMembership[];
    grantRoles: readonly string[];
    globalReach: boolean;
}>;
export type ActionGrantOperands = ActionGrantOperandFacts & Readonly<{
    subjects: readonly GrantSubject[];
    credentialValidUntil: number;
    validUntil: number;
    operandWitness: string;
}>;
export type ActionGrantOperandInput = Readonly<{
    actor: AccountActor;
    action: string;
    time: AuthoritativeTime;
    context: AccessContext;
}>;
type Read = (input: ActionGrantOperandInput) => Promise<ActionGrantOperands | null>;
export declare function installActionGrantOperandReader(access: Access, read: Read): void;
/** Native first observation for candidate preparation. The caller retains the
 * original operand facts and uses ordinary exact Access for disclosure.
 */
export declare function readActionGrantOperands(access: Access, input: ActionGrantOperandInput): Promise<ActionGrantOperands | null>;
/** Validate every positive and negative range at the exact native instant. A
 * negative proof's lower bound is minted for the read, so bind its upper only.
 */
export declare function observeActionGrantOperandRanges(client: AccessClient, facts: ActionGrantOperandFacts): Promise<{
    validUntil: number;
    witness: string;
} | null>;
export {};
