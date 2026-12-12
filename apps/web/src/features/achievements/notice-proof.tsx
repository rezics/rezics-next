import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { PageHeading } from '../../shell/page-heading';
import { AchievementDate } from './achievement-date';
import { achievementSourceLabel, type AchievementEvidence, type AchievementNoticeProof } from './contracts';

export function AchievementEvidenceList({ evidence }: { evidence: readonly AchievementEvidence[] }) {
  return (
    <ul className="min-w-0 divide-y">
      {evidence.map(({ source, reference, occurredAt }, index) => (
        <li key={`${source}:${reference}`} className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <span
            className={
              evidence[index - 1]?.occurredAt.slice(0, 10) === occurredAt.slice(0, 10)
                ? 'sr-only'
                : 'text-muted-foreground'
            }
          >
            <AchievementDate value={occurredAt} />
          </span>
          <div className="min-w-0 sm:col-start-2">
            <span className="font-medium">{achievementSourceLabel[source]}</span>
            <span className="block select-all font-mono text-xs text-muted-foreground wrap-anywhere">{reference}</span>
          </div>
        </li>
      ))}
    </ul>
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
  const heading = useRef<HTMLHeadingElement>(null);
  const proof = result.state === 'ready' ? result.proof : undefined;

  useEffect(() => {
    const focused = document.activeElement;
    if (focused === document.body || focused?.id === 'main-content') heading.current?.focus({ preventScroll: true });
  }, [result.state]);

  return (
    <section aria-labelledby={headingId} className="mx-auto grid w-full min-w-0 max-w-3xl gap-4 pb-8 wrap-anywhere">
      {navigation}
      <PageHeading aria-live="polite" ref={heading} id={headingId} tabIndex={-1}>
        {proof?.title ?? 'Achievement proof'}
      </PageHeading>
      {proof ? (
        <>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{proof.description}</p>
          <p className="text-sm text-muted-foreground">
            <span>Version {proof.version}</span>
            {' · '}
            Earned <AchievementDate value={proof.earnedAt} />
          </p>
          <div className="border-t border-border pt-4 text-sm">
            <h2 className="mb-2 text-lg font-semibold">Qualifying contributions</h2>
            <AchievementEvidenceList evidence={proof.evidence} />
          </div>
        </>
      ) : (
        <p role="status">
          {result.state === 'loading' ? 'Loading achievement proof…' : 'This achievement proof is unavailable.'}
        </p>
      )}
      {retry && (
        <Button className="justify-self-start" variant="outline" onClick={retry}>
          Try again
        </Button>
      )}
    </section>
  );
}
