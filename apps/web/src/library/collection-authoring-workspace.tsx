import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeftIcon, FilePenLineIcon, ListOrderedIcon, ListChecksIcon } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { ShellContextNavigation, useShellContextNavigationSelection } from '../shell/contextual-navigation';
import { PageHeading } from '../shell/page-heading';

const destinationClass =
  'h-auto min-h-10 w-full min-w-0 justify-start whitespace-normal text-start [overflow-wrap:anywhere]';

/** The responsive navigation contains destinations only. The single draft and its receipts stay in the route. */
export function CollectionAuthoringWorkspace({
  editing,
  title,
  memberCanvas,
  metadata,
  review,
  saveActions,
  selectionSize,
  leaveDisabled,
  onLeave,
  validationAttempt,
}: {
  editing: boolean;
  title: string;
  memberCanvas: ReactNode;
  metadata?: ReactNode;
  review?: ReactNode;
  saveActions?: ReactNode;
  selectionSize: number;
  leaveDisabled: boolean;
  onLeave: () => void;
  validationAttempt: number;
}) {
  const workspace = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const select = useShellContextNavigationSelection(workspace);
  useLayoutEffect(() => {
    if (editing) heading.current?.focus();
  }, [editing]);
  useLayoutEffect(() => {
    if (validationAttempt) workspace.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus();
  }, [validationAttempt]);
  if (!editing) return memberCanvas;

  function goTo(selector: string) {
    const target = workspace.current?.querySelector<HTMLElement>(selector);
    if (!target) return;
    const details = target.closest('details');
    if (details && !details.open) details.open = true;
    select(true, () => target);
    target.scrollIntoView?.({ block: 'start' });
  }

  return (
    <div
      ref={workspace}
      className="min-w-0 space-y-4 [&_:is(textarea,input,button,summary)]:scroll-mb-[calc(9rem+var(--bottom-nav-height,0px))]"
      data-collection-authoring-workspace
      data-collection-workbench
    >
      <ShellContextNavigation workspace label={m.collection_workbench_heading()}>
        <div className="min-w-0 space-y-1">
          <p className="px-2 pb-2 text-sm font-semibold [overflow-wrap:anywhere]">{title}</p>
          <Button
            type="button"
            variant="ghost"
            className={destinationClass}
            onClick={() => goTo('#collection-edit-details-trigger')}
          >
            <FilePenLineIcon aria-hidden="true" />
            {m.library_collection_details()}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={destinationClass}
            onClick={() => goTo('#collection-member-canvas-heading')}
          >
            <ListOrderedIcon aria-hidden="true" />
            {m.library_collection_members()}
          </Button>
          {review ? (
            <Button
              type="button"
              variant="ghost"
              className={destinationClass}
              onClick={() => goTo('[data-collection-edit-review] summary')}
            >
              <ListChecksIcon aria-hidden="true" />
              {m.rw_collections_review()}
            </Button>
          ) : null}
          <div className="mt-3 border-t border-sidebar-border pt-3">
            <Button
              type="button"
              className={destinationClass}
              variant="ghost"
              disabled={leaveDisabled}
              onClick={() => {
                select(true);
                onLeave();
              }}
            >
              <ArrowLeftIcon aria-hidden="true" />
              {m.rw_collections_back()}
            </Button>
          </div>
        </div>
      </ShellContextNavigation>
      <header className="min-w-0 space-y-1" data-collection-authoring-heading>
        <p className="text-sm font-medium text-muted-foreground">{m.collection_workbench_heading()}</p>
        <PageHeading ref={heading} tabIndex={-1} className="text-xl leading-tight sm:text-2xl">
          {title}
        </PageHeading>
      </header>
      {metadata ? (
        <div className="min-w-0 border-y border-border py-1" data-collection-metadata-slot>
          {metadata}
        </div>
      ) : null}
      <div className="min-w-0" data-collection-member-canvas-slot>
        {memberCanvas}
      </div>
      {review ? (
        <div className="min-w-0 [&_summary]:scroll-mt-24" data-collection-recovery-review-slot>
          {review}
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground" data-collection-save-help>
            {m.collection_workbench_save_help()}
          </p>
        </div>
      ) : null}
      {saveActions ? (
        <div
          className="sticky bottom-[var(--bottom-nav-height,0px)] z-20 flex min-w-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-background py-3"
          data-collection-save-actions-slot
        >
          {selectionSize > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="me-auto h-auto min-h-9 max-w-full whitespace-normal tabular-nums"
              onClick={() => goTo('#collection-selection-heading')}
            >
              {m.library_collection_selection_count({ count: selectionSize })}
            </Button>
          ) : null}
          {review ? (
            <Button
              type="button"
              variant="link"
              className="me-auto h-auto min-h-9 max-w-full whitespace-normal px-0"
              onClick={() => goTo('[data-collection-edit-review] summary')}
            >
              {m.rw_collections_review()}
            </Button>
          ) : null}
          {saveActions}
        </div>
      ) : null}
    </div>
  );
}
