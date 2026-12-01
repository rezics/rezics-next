import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { AchievementDate } from './achievement-date';
import { achievementSourceLabel, type AchievementEvidence, type AchievementNoticeProof } from './contracts';

export function AchievementEvidenceList({ evidence }: { evidence: readonly AchievementEvidence[] }) {
  return (
    <ul className="grid gap-2">
      {evidence.map(({ source, reference, occurredAt }) => (
        <li key={`${source}:${reference}`}>
          <span>{achievementSourceLabel[source]}</span>
          <span className="block text-muted-foreground">
            <span className="font-mono text-xs [overflow-wrap:anywhere]">{reference}</span>
            {' · '}
            <AchievementDate value={occurredAt} />
          </span>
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
    <section aria-labelledby={headingId} className="mx-auto grid w-full min-w-0 max-w-3xl gap-4 px-4 py-8 sm:px-6">
      <h1
        aria-live="polite"
        className="text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]"
        id={headingId}
        ref={heading}
        tabIndex={-1}
      >
        {proof?.title ?? 'Achievement proof'}
      </h1>
      {navigation}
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
