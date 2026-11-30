import type { ComponentProps, ReactNode } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { isRecord } from './shared';
import { SubjectPage } from './subject';
import { SubjectStreamDirectory } from './subject-streams';
import { PageStreamHeadingContext, ViewHeadingActions } from './view-heading';

export { SubjectFrame } from './subject-frame-header';
export { loadViewPages, subjectFrame } from './subject-frame-model';
export type { SubjectFrameData, ViewPagesLoad } from './subject-frame-model';
export { ViewHeading, ViewHeadingActions } from './view-heading';

/** A view served by the view route: the frame, the view's heading, then the view's own document. */
type SubjectViewPageProps = Omit<ComponentProps<typeof SubjectPage>, 'heading' | 'tabs' | 'tabLabels' | 'actions'> & {
  frame: ReactNode;
  label: string;
  actions?: ReactNode;
  nextHref?: string;
};

export function SubjectViewPage({ frame, label, actions, nextHref, ...page }: SubjectViewPageProps) {
  // Full-page stream leaves already own their title and continuation. Multi-group documents still need a page title.
  const streams: { type: string; props: Record<string, unknown> }[] = [];
  function visit(nodes: readonly unknown[]) {
    for (const node of nodes) {
      if (!isRecord(node) || !isRecord(node.props)) continue;
      if (
        node.props.paged === true &&
        [
          'SubjectList',
          'RelationGroups',
          'OutgoingRelations',
          'Appearances',
          'Credits',
          'ReviewList',
          'ThreadList',
        ].includes(String(node.type))
      )
        streams.push({ type: String(node.type), props: node.props });
      for (const child of Object.values(node.props)) if (Array.isArray(child)) visit(child);
    }
  }
  visit(page.page.document.content);
  const visibleStreams = page.page.streams?.selected
    ? streams.filter(({ props }) => props.id === page.page.streams?.selected)
    : streams;
  const ownHeading = visibleStreams.length === 1;
  const ownContinuation = streams.length > 0;
  return (
    <div className="flex w-full min-w-0 flex-col gap-8">
      {frame}
      <SubjectStreamDirectory
        streams={page.page.streams}
        document={page.page.document}
        locale={page.locale}
        relations={page.relations}
      />
      {ownHeading ? (
        actions ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:wrap-anywhere">
            {actions}
          </div>
        ) : null
      ) : (
        <ViewHeadingActions label={label} actions={actions} />
      )}
      <PageStreamHeadingContext value={ownHeading ? String(visibleStreams[0]!.props.id) : undefined}>
        <SubjectPage {...page} framed />
      </PageStreamHeadingContext>
      {nextHref && !ownContinuation ? (
        <a
          data-slot="next-page"
          href={nextHref}
          rel="next"
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'max-w-full whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
          )}
        >
          {m.subject_view_continue({ label }, { locale: page.locale as never })}
        </a>
      ) : null}
    </div>
  );
}
