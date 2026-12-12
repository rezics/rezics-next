import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import type { AchievementEvidence, AchievementNoticeProof } from './contracts';

function utcClock(instant: string) {
  return instant.slice(11, -1).replace(/\.000$/, '');
}

function contributionDays(evidence: readonly AchievementEvidence[]) {
  const days: { date: string; entries: { contribution: AchievementEvidence; clock: string }[] }[] = [];
  for (const contribution of evidence) {
    const instant = new Date(contribution.occurredAt).toISOString();
    const date = instant.slice(0, 10);
    const entry = { contribution, clock: utcClock(instant) };
    // Only adjacent contributions share a heading. References can repeat, even at the same instant.
    const previous = days.at(-1);
    if (previous?.date === date) previous.entries.push(entry);
    else days.push({ date, entries: [entry] });
  }
  return days;
}

function proofDateFormat() {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' });
}

function EarnedTime({ value }: { value: string }) {
  const earnedAt = new Date(value);
  return (
    <time dateTime={value} className="tabular-nums">
      {proofDateFormat().format(earnedAt)} <bdi dir="ltr">{utcClock(earnedAt.toISOString())} UTC</bdi>
    </time>
  );
}

export function AchievementEvidenceList({ evidence }: { evidence: readonly AchievementEvidence[] }) {
  const id = useId();
  if (!evidence.length) return <p className="py-2 text-muted-foreground">{m.rwproofreturn_empty()}</p>;

  const format = proofDateFormat();
  const sources = {
    'approved-post': m.rwproofreturn_post(),
    'adopted-catalogue-correction': m.rwproofreturn_correction(),
  };
  return (
    <div className="min-w-0 divide-y divide-border">
      {contributionDays(evidence).map(({ date, entries }, dayIndex) => {
        const dayId = `${id}-day-${dayIndex}`;
        return (
          <div key={dayId} className="grid min-w-0 gap-x-4 py-1 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <p id={dayId} className="pt-3 font-medium tabular-nums">
              {format.format(new Date(date))} <span className="text-xs text-muted-foreground">UTC</span>
            </p>
            <ul role="list" aria-labelledby={dayId} className="min-w-0 divide-y divide-border/60">
              {entries.map(({ contribution, clock }, index) => (
                <li key={index} className="grid min-w-0 grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 py-3">
                  <time dateTime={contribution.occurredAt} dir="ltr" className="text-muted-foreground tabular-nums">
                    {clock}
                  </time>
                  <span className="font-medium wrap-anywhere">{sources[contribution.source]}</span>
                  <bdi
                    dir="ltr"
                    className="col-span-full select-all font-mono text-xs text-muted-foreground wrap-anywhere sm:col-start-2"
                  >
                    {contribution.reference}
                  </bdi>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export type AchievementNoticeProofState =
  | { state: 'loading' | 'unavailable' }
  | { state: 'ready'; proof: AchievementNoticeProof };

export function AchievementNoticeProofPage({
  result,
  navigation,
  retry,
}: {
  result: AchievementNoticeProofState;
  navigation: ReactNode;
  retry?: () => void;
}) {
  const headingId = useId();
  const evidenceId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const proof = result.state === 'ready' ? result.proof : undefined;

  useEffect(() => {
    const focused = document.activeElement;
    if (focused === document.body || focused?.id === 'main-content') heading.current?.focus({ preventScroll: true });
  }, [result.state]);

  return (
    <section aria-labelledby={headingId} className="mx-auto grid w-full min-w-0 max-w-3xl gap-5 pb-8 wrap-anywhere">
      {navigation}
      <header className="grid min-w-0 gap-3">
        <PageHeading aria-live="polite" ref={heading} id={headingId} tabIndex={-1}>
          {proof?.title ?? m.rwproofreturn_heading()}
        </PageHeading>
        {proof && (
          <>
            {proof.description && proof.description !== proof.title ? (
              <p className="max-w-prose leading-relaxed">{proof.description}</p>
            ) : null}
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>
                {m.rwproofreturn_earned()} <EarnedTime value={proof.earnedAt} />
              </span>
              <span>{m.rwproofreturn_version({ version: String(proof.version) })}</span>
            </p>
          </>
        )}
      </header>
      {proof ? (
        <section aria-labelledby={evidenceId} className="min-w-0 border-t border-border pt-4 text-sm">
          <h2 id={evidenceId} className="text-lg font-semibold">
            {m.rwproofreturn_evidence()}
          </h2>
          <AchievementEvidenceList evidence={proof.evidence} />
        </section>
      ) : (
        <p role="status">
          {result.state === 'loading' ? m.rwproofreturn_loading() : m.rwproofreturn_unavailable()}
        </p>
      )}
      {result.state === 'unavailable' && retry && (
        <Button type="button" className="ui-control justify-self-start" variant="outline" onClick={retry}>
          {m.sources_retry()}
        </Button>
      )}
    </section>
  );
}
