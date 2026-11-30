import { Badge } from '@rezics/ui/shadcn/badge';
import { Progress } from '@rezics/ui/shadcn/progress';
import { cn } from '@rezics/ui/utils';
import { ArrowRight } from 'lucide-react';
import { useId } from 'react';

type RewardStatus = 'pending' | 'refused' | 'complete';

type AdmittedSummary = {
  admission: 'admitted';
  progress: { level: number; totalXp: number; levelStartXp: number; nextLevelXp: number | null };
  explanation: {
    kind: 'approved_opening_post' | 'source_correction';
    deltaXp: number;
    source?: { title: string; href: string };
  } | null;
  achievement?: { name: string; status: RewardStatus };
  testCredit?: { status: 'pending' | 'refused' } | { status: 'complete'; issued: string; available?: string };
};

/** The self read supplies source navigation and credit details only while the account can see them. */
export type ProgressionEarnedSummaryData = { admission: 'closed' } | AdmittedSummary;

export type ProgressionEarnedSummaryCopy = {
  heading: string;
  visibility: string;
  level: (level: number) => string;
  totalXp: (xp: number) => string;
  progressLabel: string;
  nextLevel: (remaining: number, level: number, threshold: number) => string;
  maxLevel: string;
  approvedOpeningPost: string;
  sourceCorrection: string;
  xpChange: (delta: number) => string;
  rewards: string;
  testCredit: string;
  pending: string;
  pendingReason: string;
  refused: string;
  refusedReason: string;
  unlocked: string;
  issued: string;
  amount: string;
  available: string;
};

const count = new Intl.NumberFormat('en');
const change = new Intl.NumberFormat('en', { signDisplay: 'exceptZero' });
const english: ProgressionEarnedSummaryCopy = {
  heading: 'Contribution progress',
  visibility: 'Only you can see this summary.',
  level: (level) => `Level ${count.format(level)}`,
  totalXp: (xp) => `${count.format(xp)} XP`,
  progressLabel: 'Progress to next level',
  nextLevel: (remaining, level, threshold) =>
    `${count.format(remaining)} XP to level ${count.format(level)} at ${count.format(threshold)} XP`,
  maxLevel: 'Maximum level reached',
  approvedOpeningPost: 'Opening post approved',
  sourceCorrection: 'Contribution corrected',
  xpChange: (delta) => `${change.format(delta)} XP`,
  rewards: 'Rewards',
  testCredit: 'Test credit',
  pending: 'Pending',
  pendingReason: 'Your original post is recorded. Refresh contribution progress to check for a confirmed reward result.',
  refused: 'Not awarded',
  refusedReason: 'This request was ineligible under the rules for this reward.',
  unlocked: 'Unlocked',
  issued: 'Issued',
  amount: 'Amount',
  available: 'Available to spend',
};

function RewardState({
  state,
  complete,
  copy,
}: {
  state: RewardStatus;
  complete: string;
  copy: ProgressionEarnedSummaryCopy;
}) {
  const label = state === 'complete' ? complete : state === 'pending' ? copy.pending : copy.refused;
  return (
    <Badge
      variant={state === 'complete' ? 'default' : 'outline'}
      className="h-auto max-w-full whitespace-normal wrap-anywhere"
    >
      {label}
    </Badge>
  );
}

function RewardReason({ state, copy }: { state: RewardStatus; copy: ProgressionEarnedSummaryCopy }) {
  if (state === 'complete') return null;
  return <p className="text-muted-foreground">{state === 'pending' ? copy.pendingReason : copy.refusedReason}</p>;
}

export function ProgressionEarnedSummary({
  data,
  copy = english,
}: {
  data: ProgressionEarnedSummaryData;
  copy?: ProgressionEarnedSummaryCopy;
}) {
  const headingId = useId();
  const visibilityId = useId();
  const rewardsId = useId();
  if (data.admission !== 'admitted') return null;

  const { progress, explanation, achievement, testCredit } = data;
  const { level, totalXp, levelStartXp, nextLevelXp } = progress;
  const next =
    nextLevelXp === null
      ? null
      : {
          threshold: nextLevelXp,
          label: copy.nextLevel(nextLevelXp - totalXp, level + 1, nextLevelXp),
        };

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={visibilityId}
      className="min-w-0 rounded-xl border bg-card p-4 text-card-foreground sm:p-6"
    >
      <h2 id={headingId} className="text-lg font-semibold">
        {copy.heading}
      </h2>
      <p id={visibilityId} className="mt-1 text-sm text-muted-foreground">
        {copy.visibility}
      </p>
      <div className={cn('mt-4', (achievement || testCredit) && 'grid min-w-0 gap-5 md:grid-cols-2 md:gap-6')}>
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="text-2xl font-semibold tabular-nums">{copy.level(level)}</p>
            <p className="text-sm text-muted-foreground tabular-nums">{copy.totalXp(totalXp)}</p>
          </div>
          {next === null ? (
            <p className="text-sm text-muted-foreground">{copy.maxLevel}</p>
          ) : (
            <div className="space-y-2">
              <Progress
                min={levelStartXp}
                max={next.threshold}
                value={totalXp}
                aria-label={copy.progressLabel}
                getAriaValueText={() => next.label}
              />
              <p className="text-sm text-muted-foreground tabular-nums">{next.label}</p>
            </div>
          )}
          {explanation && (
            <div className="space-y-1 border-t pt-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="font-medium">
                  {explanation.kind === 'approved_opening_post' ? copy.approvedOpeningPost : copy.sourceCorrection}
                </p>
                <p className="tabular-nums">{copy.xpChange(explanation.deltaXp)}</p>
              </div>
              {explanation.source && (
                <a
                  href={explanation.source.href}
                  className="inline-flex min-h-7 w-fit max-w-full items-center gap-1.5 rounded-sm text-primary underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0 wrap-anywhere">{explanation.source.title}</span>
                  <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 rtl:rotate-180" />
                </a>
              )}
            </div>
          )}
        </div>
        {(achievement || testCredit) && (
          <section
            aria-labelledby={rewardsId}
            className="min-w-0 space-y-3 border-t pt-4 md:border-t-0 md:border-s md:ps-6 md:pt-0"
          >
            <h3 id={rewardsId} className="text-sm font-semibold">
              {copy.rewards}
            </h3>
            <ul className="divide-y overflow-hidden rounded-lg border">
              {achievement && (
                <li className="space-y-2 p-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="min-w-0 font-medium wrap-anywhere">{achievement.name}</p>
                    <RewardState state={achievement.status} complete={copy.unlocked} copy={copy} />
                  </div>
                  <RewardReason state={achievement.status} copy={copy} />
                </li>
              )}
              {testCredit && (
                <li className="space-y-2 p-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="font-medium">{copy.testCredit}</p>
                    <RewardState state={testCredit.status} complete={copy.issued} copy={copy} />
                  </div>
                  <RewardReason state={testCredit.status} copy={copy} />
                  {testCredit.status === 'complete' && (
                    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-muted-foreground">
                      <dt>{copy.amount}</dt>
                      <dd className="text-end text-foreground tabular-nums">
                        <bdi>{testCredit.issued}</bdi>
                      </dd>
                      {testCredit.available !== undefined && (
                        <>
                          <dt>{copy.available}</dt>
                          <dd className="text-end text-foreground tabular-nums">
                            <bdi>{testCredit.available}</bdi>
                          </dd>
                        </>
                      )}
                    </dl>
                  )}
                </li>
              )}
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}
