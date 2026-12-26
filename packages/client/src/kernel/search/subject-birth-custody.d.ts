import type { Pool } from 'pg';
import { runProjectionReservation } from '../command/command.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { IndexAction } from './document.ts';
export type SubjectBirthObservation = Readonly<{
    epoch: number;
    position: string;
    ids: readonly string[];
}>;
export type WriterEnrollment = IdentityNativeReceipt | Awaited<ReturnType<typeof runProjectionReservation>>;
export declare function enrollmentCut(enrollment: WriterEnrollment): bigint;
type Admission = Readonly<{
    target: string;
    consumer: string;
    incarnation: string;
    alias: string;
    original: string;
    token: string;
    observation?: SubjectBirthObservation;
}>;
/** Prove first absence and commit the writer before reading any Subject or preparing an action. */
export declare function enrollSubjectBirth(pool: Pool, partition: number, admission: Admission): Promise<{
    value: {
        kind: 'reservation';
        partition: number;
        epoch: number;
        through: bigint;
        transactionId: string;
    };
    admission: Readonly<{
        target: string;
        consumer: string;
        incarnation: string;
        alias: string;
        original: string;
        token: string;
        observation?: SubjectBirthObservation;
    }>;
} | {
    value: {
        partition: number;
        transactionId: string;
        epoch: number;
        position: bigint;
    };
    admission: Readonly<{
        target: string;
        consumer: string;
        incarnation: string;
        alias: string;
        original: string;
        token: string;
        observation?: SubjectBirthObservation;
    }>;
} | undefined>;
export type SettleBookBirth = (item: string) => Promise<void>;
/** No client, command or lock survives either external observation. The
 * caller owns allocation verification before dispatch and settlement. */
export declare function dispatchBookBirth(pool: Pool, admission: Admission, receipt: WriterEnrollment, action: Extract<IndexAction, {
    op: 'index';
}>, intent: string): Promise<SettleBookBirth>;
export {};
