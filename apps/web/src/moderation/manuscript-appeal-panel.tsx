import { cursorPageNavigation } from '../search/visited-pages';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { ResourceIdentifier } from '../resource-identifier';
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { AppealDate } from './appeal-evidence';
import { AppealReviewDetail } from './workbench-appeal';
import { moderationControl, ModerationReadNotice } from './presentation';
import { loadManuscriptAppeals } from './manuscript-appeal-read';
import { manuscriptAppealVisit } from './manuscript-appeal-visit';
import type { ManuscriptAppealsProps } from './manuscript-appeals';

export default function ManuscriptAppealPanel({
  reportId,
  documentId,
  readerOrigin,
  onUnresolvedChange,
  onDetailChange,
  onClose,
}: ManuscriptAppealsProps & { onClose: () => void }) {
  const cache = useQueryClient();
  const visit = useMemo(
    () =>
      manuscriptAppealVisit(
        cache,
        {
          reportId,
          documentId,
          readerOrigin,
          ...(onUnresolvedChange ? { onUnresolvedChange } : {}),
        },
        (data, signal, headers) => loadManuscriptAppeals({ data, signal, ...(headers ? { headers } : {}) }),
      ),
    [cache, reportId, documentId, readerOrigin, onUnresolvedChange],
  );
  const { page, generation, address, pages, locked, conflict, restarted } = useSyncExternalStore(
    visit.subscribe,
    visit.snapshot,
    visit.snapshot,
  );
  useLayoutEffect(() => visit.start(), [visit]);
  const inspecting = page.state === 'selected';
  useLayoutEffect(() => {
    if (!inspecting || !onDetailChange) return;
    onDetailChange(true);
    return () => onDetailChange(false);
  }, [inspecting, onDetailChange]);
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useRef<string | undefined>(undefined);
  const focusChange = useRef(false);
  const rowButton = useRef<HTMLButtonElement>(null);
  function navigate(trigger: HTMLButtonElement, keyboard: boolean, run: () => unknown, returnId?: string) {
    returning.current = undefined;
    if (keyboard && trigger === document.activeElement) {
      heading.current?.focus();
      returning.current = returnId;
    }
    void run();
  }
  useLayoutEffect(() => {
    if (page.state === 'loading') return;
    if (focusChange.current && document.activeElement === heading.current)
      heading.current
        ?.closest('section')
        ?.querySelector<HTMLElement>('[data-appeal-change], [data-appeal-retry]')
        ?.focus();
    focusChange.current = false;
    if (!returning.current) return;
    if (page.state === 'ready' && document.activeElement === heading.current) rowButton.current?.focus();
    returning.current = undefined;
  }, [page]);
  const action = { type: 'button', className: moderationControl, variant: 'outline', disabled: locked } as const;
  const lock = (value: boolean) => visit.lock(generation, value);
  const back = (
    <Button
      {...action}
      onClick={(event) => navigate(event.currentTarget, event.detail === 0, visit.queue, address.selection?.id)}
    >
      {m.moderation_workbench_history_return()}
    </Button>
  );
  return (
    <section
      aria-label={m.moderation_appeals_heading()}
      onPointerDownCapture={() => {
        focusChange.current = false;
        returning.current = undefined;
      }}
      className="min-w-0 space-y-4 border-t pt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={heading} tabIndex={-1} className="font-semibold">
          {m.decision_manuscript()} · {m.moderation_appeals_tab()}
        </h3>
        <Button {...action} onClick={onClose}>
          {m.moderation_history_close_receipt()}
        </Button>
      </div>
      {page.state === 'loading' ? (
        <p role="status">{m.moderation_appeals_read_loading()}</p>
      ) : page.state === 'selected' ? (
        <AppealReviewDetail
          key={generation}
          appeal={page.appeal}
          originalTarget={{ kind: 'manuscript', id: documentId }}
          returnControl={back}
          nativeSession={page.nativeSession}
          isCurrent={() => visit.canCommand(generation)}
          onUnresolvedChange={lock}
          onDraftChange={lock}
          conflict={{
            ...(conflict ? { previousAttempt: conflict.attempt } : {}),
            onConflict: (attempt, keyboard) => {
              focusChange.current = keyboard;
              if (keyboard) heading.current?.focus();
              void visit.afterConflict(generation, attempt);
            },
          }}
        />
      ) : page.state === 'ready' ? (
        <>
          <h4 className="text-sm font-medium">{m.moderation_workbench_queue_appeals()}</h4>
          {restarted ? <p role="status">{m.moderation_appeals_read_restarted()}</p> : null}
          {page.appeals.length ? (
            <ol className="divide-y">
              {page.appeals.map((row) => (
                <li key={row.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 text-sm">
                    <p>
                      {m.moderation_queue_submitted()} <AppealDate value={row.createdAt} />
                    </p>
                    <ResourceIdentifier
                      label={m.moderation_case_details_appeal_id()}
                      value={row.id}
                      peers={page.appeals.map((item) => item.id)}
                    />
                  </div>
                  <Button
                    {...action}
                    aria-label={m.moderation_workbench_open_case({ id: row.id })}
                    ref={returning.current === row.id ? rowButton : undefined}
                    onClick={(event) => navigate(event.currentTarget, event.detail === 0, () => visit.inspect(row.id))}
                  >
                    {m.moderation_appeal_review()}
                  </Button>
                </li>
              ))}
            </ol>
          ) : (
            <p role="status">{page.next ? m.moderation_appeals_read_sparse() : m.moderation_appeals_empty()}</p>
          )}
          <VisitedPageNavigation
            {...cursorPageNavigation(pages, page.next, (target, trigger, keyboard) =>
              navigate(trigger, keyboard, () => visit.turn(generation, target)),
            )}
            section={m.moderation_appeals_tab()}
            busy={locked}
          />
        </>
      ) : (
        <ModerationReadNotice
          role="alert"
          message={
            page.state === 'stale'
              ? m.moderation_appeals_read_stale()
              : page.state === 'closed'
                ? m.moderation_appeals_read_closed()
                : m.moderation_appeals_read_unavailable()
          }
        >
          {page.state === 'stale' ? (
            <Button {...action} onClick={(event) => navigate(event.currentTarget, event.detail === 0, visit.restart)}>
              {m.moderation_appeals_read_restart()}
            </Button>
          ) : null}
          {page.state === 'unavailable' ? (
            <Button
              data-appeal-retry
              {...action}
              onClick={(event) => navigate(event.currentTarget, event.detail === 0, visit.refresh)}
            >
              {m.moderation_appeals_read_retry()}
            </Button>
          ) : null}
          {address.selection && page.state !== 'stale' ? back : null}
        </ModerationReadNotice>
      )}
      {page.state === 'ready' || page.state === 'selected' ? (
        <Button {...action} onClick={(event) => navigate(event.currentTarget, event.detail === 0, visit.refresh)}>
          {m.moderation_queue_refresh()}
        </Button>
      ) : null}
    </section>
  );
}
