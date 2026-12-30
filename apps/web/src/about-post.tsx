import { type ComponentProps, createContext, lazy, Suspense, useContext, type ReactNode } from 'react';
import type { subjectIntroduction } from './subject/about-selection';
import type { ExactRevisionIdentity } from './threads/exact-revision';

type Owner = { kind: 'subject'; id: string; context: string } | { kind: 'realm'; id: string };
export type AboutPlacement =
  | NonNullable<ReturnType<typeof subjectIntroduction>>
  | (ExactRevisionIdentity & { owner: { kind: 'realm'; id: string }; language: string })
  | (ExactRevisionIdentity & { owner: { kind: 'collection'; id: string }; language: string });

/** The host supplies its selected placement. A mention or a recent discussion cannot select a post. */
const Selection = createContext<AboutPlacement | undefined>(undefined);
export const ReviewSummarySelection = createContext<{ node: string; pending: boolean; subject: string } | undefined>(
  undefined,
);
export const AboutPostProvider = Selection.Provider;
const Article = lazy(() => import('./threads/about-article'));

/** A Library placement is only supplied by the currently disclosed curated list detail. */
export function CollectionAboutPost({
  id,
  title,
  article,
}: {
  id: string;
  title: string;
  article: ExactRevisionIdentity & { language: string };
}) {
  const selection = { ...article, owner: { kind: 'collection' as const, id } };
  return (
    <Suspense fallback={null}>
      <Article key={JSON.stringify(selection)} selection={selection} title={title} />
    </Suspense>
  );
}

const LivingArticle = lazy(() => import('./threads/review-summary'));

export function ReviewSummary(props: ComponentProps<typeof LivingArticle>) {
  return (
    <Suspense fallback={null}>
      <LivingArticle {...props} />
    </Suspense>
  );
}

export function useReviewSummary(node: string, subject: string, place?: string) {
  const placement = useContext(ReviewSummarySelection);
  if (placement?.node !== node) return;
  if (placement.subject === subject && place) return placement;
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
