import { Badge } from '@rezics/ui/shadcn/badge';
import { Progress } from '@rezics/ui/shadcn/progress';
import { cn } from '@rezics/ui/utils';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

type RewardStatus = 'pending' | 'refused' | 'complete';

type AdmittedSummary = {
  admission: 'admitted';
  progress: { level: number; totalXp: number; levelStartXp: number; nextLevelXp: number | null };
  explanation: {
    kind: 'approved_opening_post' | 'source_correction';
    deltaXp: number;
  } | null;
  achievement?: { name: string; status: RewardStatus };
  testCredit?: { status: 'pending' | 'refused' } | { status: 'complete'; issued: string; available?: string };
};

/** Contribution activity identifies a reason and amount. It cannot authorize a post link. */
export type ProgressionEarnedSummaryData = { admission: 'closed' } | AdmittedSummary;

type ProgressionEarnedSummaryCopy = {
  heading: string;
  visibility: string;
  level: (level: number) => string;
  totalXp: (xp: number) => string;
  progressLabel: string;
  nextLevel: (remaining: number, level: number) => string;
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

function summaryCopy(): ProgressionEarnedSummaryCopy {
  const count = new Intl.NumberFormat(getLocale());
  const change = new Intl.NumberFormat(getLocale(), { signDisplay: 'exceptZero' });
  return {
    heading: m.contribution_track_title(),
    visibility: m.contribution_track_visibility(),
    level: (level) => m.contribution_track_level({ level: count.format(level) }),
    totalXp: (xp) => `${count.format(xp)} XP`,
    progressLabel: m.contribution_track_label(),
    nextLevel: (remaining, level) => m.checkin_xp_to_level({ remaining, level }),
    maxLevel: m.contribution_track_max(),
    approvedOpeningPost: m.contribution_track_approved(),
    sourceCorrection: m.contribution_track_correction(),
    xpChange: (delta) => `${change.format(delta)} XP`,
    rewards: m.contribution_track_rewards(),
    testCredit: m.contribution_track_credit(),
    pending: m.contribution_track_waiting(),
    pendingReason: m.contribution_track_reason(),
    refused: m.contribution_track_refused(),
    refusedReason: m.contribution_track_refusal(),
    unlocked: m.contribution_track_unlocked(),
    issued: m.contribution_track_issued(),
    amount: m.contribution_track_amount(),
    available: m.contribution_track_available(),
  };
}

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

export function ProgressionEarnedSummary({ data }: { data: ProgressionEarnedSummaryData }) {
  const headingId = useId();
  const visibilityId = useId();
  const rewardsId = useId();
  if (data.admission !== 'admitted') return null;

  const copy = summaryCopy();
  const { progress, explanation, achievement, testCredit } = data;
  const { level, totalXp, levelStartXp, nextLevelXp } = progress;
  const next =
    nextLevelXp === null
      ? null
      : {
          threshold: nextLevelXp,
          label: copy.nextLevel(nextLevelXp - totalXp, level + 1),
        };

  return (
    <section aria-labelledby={headingId} aria-describedby={visibilityId} className="min-w-0">
      <h2 tabIndex={-1} id={headingId} className="text-lg font-semibold">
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
          <p className="text-sm leading-relaxed">{m.contribution_track_help()}</p>
          {explanation && (
            <div className="space-y-1 border-t pt-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="font-medium">
                  {explanation.kind === 'approved_opening_post' ? copy.approvedOpeningPost : copy.sourceCorrection}
                </p>
                <p className="tabular-nums">{copy.xpChange(explanation.deltaXp)}</p>
              </div>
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
            <ul className="divide-y divide-border border-y border-border">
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
