import { createContext, lazy, Suspense, useContext, type ReactNode } from 'react';
import type { subjectIntroduction, subjectReviewSummary } from './subject/about-selection';
import type { ExactRevisionIdentity } from './threads/exact-revision';

type Owner = { kind: 'subject'; id: string; context: string } | { kind: 'realm'; id: string };
export type AboutPlacement =
  | NonNullable<ReturnType<typeof subjectIntroduction>>
  | (ExactRevisionIdentity & { owner: { kind: 'realm'; id: string }; language: string });

/** The host supplies its selected placement. A mention or a recent discussion cannot select a post. */
const Selection = createContext<AboutPlacement | undefined>(undefined);
export const ReviewSummarySelection = createContext<
  | {
      node: string;
      pending: boolean;
      selection: NonNullable<ReturnType<typeof subjectReviewSummary>>;
    }
  | undefined
>(undefined);
export const AboutPostProvider = Selection.Provider;
const Article = lazy(() => import('./threads/about-article'));

export function useReviewSummary(node: string, subject: string, place?: string) {
  const placement = useContext(ReviewSummarySelection);
  if (placement?.node !== node) return;
  const { selection } = placement;
  if (selection.owner.id === subject && selection.place === place) return placement;
}

export function ReviewSummary({
  selection,
  onSettled,
  headingLevel,
}: {
  selection: NonNullable<ReturnType<typeof subjectReviewSummary>>;
  onSettled: () => void;
  headingLevel: 2 | 3;
}) {
  return (
    <Suspense fallback={null}>
      <Article
        key={JSON.stringify(selection)}
        selection={selection}
        title={undefined}
        editorial={{ place: selection.place, headingLevel, onSettled }}
      />
    </Suspense>
  );
}

export function AboutPost({ owner, title, children }: { owner: Owner; title?: string; children?: ReactNode }) {
  const selection = useContext(Selection);
  if (
    !selection ||
    selection.owner.kind !== owner.kind ||
    selection.owner.id !== owner.id ||
    (owner.kind === 'subject' && (selection.owner.kind !== 'subject' || owner.context !== selection.owner.context))
  )
    return children ?? null;
  return (
    <Suspense fallback={children ?? null}>
      <Article key={JSON.stringify(selection)} selection={selection} title={title}>
        {children}
      </Article>
    </Suspense>
  );
}
