import type { ReactNode } from 'react';
import { ContentSection } from '@rezics/ui/content-section';
import { realmShelfHeading, type RealmReadingNode } from '../realm-reading-return';
import type { useShelfContinuationFocus } from '../publication-controls-view';

/** Section jumps and native continuation share the same named focus target. */
export function RealmShelfSection({
  node,
  title,
  address,
  focus,
  continuation,
  children,
}: {
  node: RealmReadingNode;
  title: string;
  address?: string | undefined;
  focus: Pick<ReturnType<typeof useShelfContinuationFocus>, 'boundaryRef' | 'announcement'>;
  continuation: ReactNode;
  children: ReactNode;
}) {
  const id = realmShelfHeading[node];
  return (
    <ContentSection data-slot={`realm-community-${node}`} className="space-y-5 pt-6 sm:pt-8" aria-labelledby={id}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
        <h2
          ref={focus.boundaryRef}
          tabIndex={-1}
          id={id}
          className="scroll-mt-6 text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {title}
        </h2>
        {address && <bdi className="text-sm text-muted-foreground wrap-anywhere">{address}</bdi>}
      </div>
      {children}
      {continuation}
      <p role="status" className="sr-only">
        {focus.announcement}
      </p>
    </ContentSection>
  );
}
