import type { Pool } from 'pg';
import type { Actor, AccountActor } from '../request/access.ts';
import { type ContributionProgress } from '../progression/track.ts';
import type { FirstPostReceipt, FirstPostActionReceipt } from './first-post.ts';
type Explanation = {
    kind: 'approved_opening_post' | 'source_correction';
    deltaXp: number;
};
type Achievement = {
    name: string;
    status: 'pending' | 'refused' | 'complete';
};
type TestCredit = {
    status: 'pending' | 'refused';
} | {
    status: 'complete';
    issued: string;
    available?: string;
};
type PrivateProgressionSummary = {
    admission: 'closed';
} | {
    admission: 'admitted';
    progress: ContributionProgress;
    explanation: Explanation | null;
    achievement?: Achievement;
    testCredit?: TestCredit;
};
type RewardReader<T> = (actor: AccountActor, action: FirstPostActionReceipt) => Promise<T | null>;
export interface FirstPostViewPorts {
    /** Requires current own-account authority and private trial admission for a verified actor. */
    authorize(actor: AccountActor): Promise<boolean>;
    readReceipt(accountId: string): Promise<FirstPostReceipt | null>;
    /** Each owner applies its current admission before disclosing a result, including a pending result. */
    readAchievement: RewardReader<Achievement>;
    readTestCredit: RewardReader<TestCredit>;
}
/** Self only. Owner references, source identities and other accounts are absent from the view. */
export declare function readFirstPostProgression(pool: Pool, ports: FirstPostViewPorts, actor: Actor): Promise<PrivateProgressionSummary>;
export {};
