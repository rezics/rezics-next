import { useEffect, useId, useRef, type ReactNode } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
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
    <details>
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center text-primary outline-offset-2">
        {m.rwproofreturn_earned()}{' '}
        <time dateTime={value} className="tabular-nums">
          {proofDateFormat().format(earnedAt)} <bdi dir="ltr">{earnedAt.toISOString().slice(11, 16)} UTC</bdi>
        </time>
      </NativeDisclosureSummary>
      <bdi className="ps-5 tabular-nums" dir="ltr">
        {utcClock(earnedAt.toISOString())} UTC
      </bdi>
    </details>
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
      <p className="pt-1 pb-3 text-muted-foreground">{m.rwproofreturn_exact()}</p>
      {contributionDays(evidence).map(({ date, entries }, dayIndex) => {
        const dayId = `${id}-day-${dayIndex}`;
        return (
          <div key={dayId} className="grid min-w-0 gap-x-4 py-1 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <p id={dayId} className="pt-3 font-medium tabular-nums">
              {format.format(new Date(date))} <span className="text-xs text-muted-foreground">UTC</span>
            </p>
            <ul role="list" aria-labelledby={dayId} className="min-w-0 divide-y divide-border/60">
              {entries.map(({ contribution, clock }, index) => (
                <li key={index} className="min-w-0">
                  <details>
                    <NativeDisclosureSummary
                      aria-label={m.rwproofreturn_detail({
                        source: sources[contribution.source],
                        time: clock.slice(0, 5),
                        index: index + 1,
                      })}
                      className="ui-control min-w-0 cursor-pointer content-center py-2 text-primary outline-offset-2"
                    >
                      <span className="shrink-0 text-muted-foreground tabular-nums whitespace-nowrap" dir="ltr">
                        {clock.slice(0, 5)}
                      </span>
                      <span className="font-medium wrap-anywhere">{sources[contribution.source]}</span>
                    </NativeDisclosureSummary>
                    <div className="grid gap-1 pb-3 ps-5 text-muted-foreground">
                      <bdi dir="ltr">
                        <time dateTime={contribution.occurredAt} className="tabular-nums">
                          {clock}
                        </time>{' '}
                        UTC
                      </bdi>
                      <bdi dir="ltr" className="select-all font-mono text-xs wrap-anywhere">
                        {contribution.reference}
                      </bdi>
                    </div>
                  </details>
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
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <EarnedTime value={proof.earnedAt} />
              <span>{m.rwproofreturn_version({ version: String(proof.version) })}</span>
            </div>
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
        <p role="status">{result.state === 'loading' ? m.rwproofreturn_loading() : m.rwproofreturn_unavailable()}</p>
      )}
      {result.state === 'unavailable' && retry && (
        <Button type="button" className="ui-control justify-self-start" variant="outline" onClick={retry}>
          {m.sources_retry()}
        </Button>
      )}
    </section>
  );
}
