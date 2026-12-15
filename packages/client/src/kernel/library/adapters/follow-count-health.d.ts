import { type CountRuntime } from './follow-count-runtime.ts';
export { requireFollowCountHealth, readFollowCountHealthObservation, type FollowCountHealthObservation, } from './follow-count-observation.ts';
/** A uniform sample of all 4,096 installed leaves. Hold only the placement
 * and restore witnesses plus the health root. A changing tree, a partial
 * installation or any open work stays with the ordinary sweep. */
export declare function sampleIdleFollowCountTree({ pool }: Pick<CountRuntime, 'pool'>): Promise<boolean>;
/** A scheduled page shares a checkout and reduces each affected ancestor once.
 * Each home still has its own native fence, coverage, and indexed pending probes. */
export declare function sampleFollowCountHealthPage(deps: CountRuntime, partitions: number[]): Promise<number[]>;
export declare function sampleFollowCountHealth(deps: CountRuntime, partition: number): Promise<void>;
