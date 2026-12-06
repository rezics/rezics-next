export declare const ADMISSION_LIMITS: {
    readonly permits: 8;
    readonly reserved: 2;
    readonly bearer: 4;
    readonly queue: 32;
};
export type AdmissionLane = 'normal' | 'reserved';
export type JobContext = {
    deadline: number;
    signal?: AbortSignal;
};
type AdmissionWork = AdmissionLane | 'bearer';
type Limits = {
    permits: number;
    reserved: number;
    bearer?: number;
    queue: number;
    normalQueue?: number;
};
type AdmissionYieldOptions = {
    reserveReturn: true;
};
/** Temporarily releases a permit during an explicit wait, then fairly reacquires it.
 * With a reserved return, keep the live permit if the existing queue has no return position.
 */
export type AdmissionYield = <T>(wait: () => Promise<T>, options?: AdmissionYieldOptions) => Promise<T>;
export declare function requireLiveJob(context: JobContext): void;
export declare class Admission {
    private readonly limits;
    private readonly active;
    private readonly queues;
    private queued;
    private readonly normalJobs;
    private reservedNormalReturns;
    constructor(limits?: Limits);
    get running(): Readonly<Record<AdmissionWork, number>>;
    get waiting(): number;
    /** Untouched credentials need no account checkout when their next native stage cannot even queue. */
    verify<T>(context: JobContext, requiresNormal: boolean, verify: () => Promise<T>): Promise<T>;
    private requireNormalCapacity;
    private queueFull;
    private canReserveNormalReturn;
    /** A sequential Access preparation may use the enclosing native job's live permit. */
    prepare<T>(context: JobContext, job: () => Promise<T>, permit?: AdmissionYield): Promise<T>;
    run<T>(lane: AdmissionWork, context: JobContext, job: (yieldPermit: AdmissionYield) => T | Promise<T>): Promise<T>;
    private acquire;
    private available;
    private release;
    private clear;
    private detach;
    private remove;
    private drain;
}
export {};
