import type { PoolClient } from 'pg';
import type { CommandEvent } from './command.ts';
declare const routines: {
    readonly search_subject_enroll: 'search.subject_birth_enroll';
    readonly search_subject_dispatch: 'search.subject_birth_dispatch';
    readonly search_subject_settle: 'search.subject_birth_settle';
};
declare const reservations: {
    readonly semantic_initial_holder: 'semantic.install_initial_holder';
    readonly search_subject_reserve: 'search.subject_birth_reserve';
    readonly search_subject_launch: 'search.subject_birth_launch';
    readonly search_subject_confirm: 'search.subject_birth_confirm';
};
export type ReservationInput = {
    partition: number;
    operation: keyof typeof reservations;
    payload: object;
};
export type ProjectionReceipt = Readonly<{
    transactionId: string;
    epoch: number;
    position: bigint;
}>;
/** The writer's transaction observed this cut. It did not take that position. */
export type ProjectionSettlement = Readonly<{
    kind: 'settlement';
    partition: number;
    epoch: number;
    through: bigint;
    transactionId: string;
}>;
export type ProjectionInput = {
    partition: number;
    operation: keyof typeof routines;
    payload: object;
    events: readonly CommandEvent[];
};
export declare function isProjectionCommandDeclined(error: unknown): boolean;
/** Only a successfully executed statement can supply an attempted coordinate.
 * A failed COMMIT still needs independent native reconciliation. */
export declare function projectionPlan(input: ProjectionInput): {
    reservation: boolean;
    confirms: boolean;
    settlement: ProjectionSettlement | undefined;
    events: {
        type: string;
        data: {};
    }[];
    run(client: PoolClient, partition: number, transactionId: string, id?: string): Promise<{
        epoch: number;
        position: bigint;
    }[]>;
    attempted: ProjectionReceipt | undefined;
};
export declare function reservationPlan(input: ReservationInput): {
    reservation: boolean;
    confirms: boolean;
    settlement: ProjectionSettlement | undefined;
    events: {
        type: string;
        data: {};
    }[];
    run(client: PoolClient, partition: number, transactionId: string, id?: string): Promise<{
        epoch: number;
        position: bigint;
    }[]>;
    attempted: ProjectionReceipt | undefined;
};
export {};
