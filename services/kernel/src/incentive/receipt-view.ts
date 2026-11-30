import type { Pool } from 'pg';
import type { Actor, AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readContributionTrack, type ContributionProgress } from '../progression/track.ts';
import type { FirstPostReceipt, FirstPostActionResult } from './first-post.ts';

type Explanation = { kind: 'approved_opening_post' | 'source_correction'; deltaXp: number };
type Achievement = { name: string; status: 'pending' | 'refused' | 'complete' };
type TestCredit = { status: 'pending' | 'refused' } | { status: 'complete'; issued: string; available?: string };

type PrivateProgressionSummary =
  | { admission: 'closed' }
  | {
      admission: 'admitted';
      progress: ContributionProgress;
      explanation: Explanation | null;
      achievement?: Achievement;
      testCredit?: TestCredit;
    };
type RewardReader<T> = (actor: AccountActor, result: FirstPostActionResult | null) => Promise<T | null>;

export interface FirstPostViewPorts {
  /** Requires current own-account authority and private trial admission for a verified actor. */
  authorize(actor: AccountActor): Promise<boolean>;
  readReceipt(accountId: string): Promise<FirstPostReceipt | null>;
  /** Each owner applies its current admission before disclosing a result, including a pending result. */
  readAchievement: RewardReader<Achievement>;
  readTestCredit: RewardReader<TestCredit>;
}

/** Self only. Owner references, source identities and other accounts are absent from the view. */
export async function readFirstPostProgression(
  pool: Pool,
  ports: FirstPostViewPorts,
  actor: Actor,
): Promise<PrivateProgressionSummary> {
  if (actor.kind !== 'account' || actor.requestedBy !== null || routeOf(actor.accountId) === null) {
    return { admission: 'closed' };
  }
  if (!(await ports.authorize(actor))) return { admission: 'closed' };

  const [{ progress, activity }, reward] = await Promise.all([
    readContributionTrack(pool, actor.accountId),
    ports.readReceipt(actor.accountId),
  ]);
  const latest = activity.at(-1);
  const explanation: Explanation | null = latest
    ? {
        kind: latest.kind === 'first_post' ? 'approved_opening_post' : 'source_correction',
        deltaXp: latest.xpDelta,
      }
    : null;
  const [achievement, testCredit] = reward
    ? await Promise.all([
        ports.readAchievement(actor, reward.actions.achievement.result),
        ports.readTestCredit(actor, reward.actions.test_credit.result),
      ])
    : [null, null];
  if (!(await ports.authorize(actor))) return { admission: 'closed' };
  return {
    admission: 'admitted',
    progress,
    explanation,
    ...(achievement === null ? {} : { achievement }),
    ...(testCredit === null ? {} : { testCredit }),
  };
}
