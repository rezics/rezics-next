export declare const ADMISSION_LIMITS: {
    readonly permits: 8;
    readonly reserved: 2;
    readonly bearer: 4;
    readonly queue: 32;
};
export declare const ADMISSION_RETURN_LIMIT = 2;
export type AdmissionLane = 'normal' | 'reserved';
export type JobContext = {
    deadline: number;
    signal?: AbortSignal;
    /** Last entry time across queues. A funded return keeps the original deadline. */
    admitBy?: number;
};
type AdmissionWork = AdmissionLane | 'bearer';
type Limits = {
    permits: number;
    reserved: number;
    bearer?: number;
    queue: number;
    normalQueue?: number;
    returning?: number;
};
type AdmissionYieldOptions<T> = {
    reserveReturn: true;
    ifUnfunded?: () => Promise<T>;
};
/** Temporarily releases a permit during an explicit wait, then fairly reacquires it.
 * A wait that cannot reserve a return keeps its permit and takes its supplied alternative.
 */
export type AdmissionYield = <T>(wait: () => Promise<T>, options?: AdmissionYieldOptions<T>) => Promise<T>;
export declare function requireLiveJob(context: JobContext): void;
export declare function requireEntry(context: JobContext, lane: AdmissionWork): number;
export declare class Admission {
    readonly search?: Admission | undefined;
    private readonly limits;
    private readonly active;
    private readonly queues;
    private readonly continuations;
    private readonly continuationLimit;
    private ordinaryStarts;
    private queued;
    private normalFollowersWaiting;
    private readonly normalJobs;
    private reservedNormalReturns;
    private publishing;
    readonly publicationReserved: boolean;
    constructor(limits?: Limits, search?: Admission | undefined, dedicatedSearch?: boolean);
    get running(): Readonly<Record<AdmissionWork, number>>;
    get waiting(): number;
    get normalConcurrency(): number;
    /** A single producer class may reserve at most half the shared waiting room. */
    get normalWaitShare(): number;
    get waitingNormal(): number;
    /** Untouched credentials need no account checkout when their next native stage cannot even queue. */
    verify<T>(context: JobContext, requiresNormal: boolean, verify: () => Promise<T>): Promise<T>;
    private requireNormalCapacity;
    private queueFull;
    private normalQueueFull;
    /** Charge an original waiting before Normal admission. It does not request a permit. */
    reserveNormalFollower(context: JobContext): (() => void) | undefined;
    private canReserveNormalReturn;
    /** A sequential Access preparation may use the enclosing native job's live permit. */
    prepare<T>(context: JobContext, job: () => Promise<T>, permit?: AdmissionYield): Promise<T>;
    /** A funded group runs one original at a time, with that original's own Access job and deadline. */
    runNormalMember<T>(permit: AdmissionYield, context: JobContext, work: () => Promise<T>): Promise<T>;
    /** At a caller-owned suspension point, let peers prepare serially on the same permit. */
    pauseNormalMember<T>(permit: AdmissionYield, context: JobContext, work: () => Promise<T>): Promise<T>;
    run<T>(lane: AdmissionWork, context: JobContext, job: (yieldPermit: AdmissionYield) => T | Promise<T>, stage?: 'entry' | 'owner_readiness' | 'continuation' | 'publication'): Promise<T>;
    private acquire;
    /** One position inside the dedicated Search listener's Normal limit.
     * Returns and ordinary continuations stay inside the ordinary allowance. */
    private publication;
    private available;
    private release;
    private clear;
    private detach;
    private remove;
    private drain;
}
export {};
