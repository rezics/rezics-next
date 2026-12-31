import { ResourceIdentifier } from '../../resource-identifier';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId } from 'react';
import type { WorkbenchWindowMove, WorkbenchWindowView } from '../workbench-queue/window-history';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { WorkbenchWindowNavigation, type WindowClick } from '../workbench-queue/window-navigation';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { threadLocation } from '../../threads/thread-href';
import { workbenchSearch, type WorkbenchSearch } from '../workbench-queue/scope';
import { reportTargetKind } from '../../report/submission';
import { RevisionScope } from '../revision-scope';
import type { HistoryRead } from './read';
import { ModerationReference, moderationControl } from '../presentation';

const control = moderationControl;

function time(value: string) {
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))}
    </time>
  );
}

function appealOutcome(appeal: { outcome: 'reversed' | 'upheld' | null }) {
  if (appeal.outcome === 'reversed') return m.decision_appeal_reversed();
  if (appeal.outcome === 'upheld') return m.decision_appeal_upheld();
  return m.decision_status_pending();
}

/** Board moderation receipts deliberately have no author appeal controls. All
 * current navigation comes from the selected exact reader's native context. */
function SelectedReceipt({ selected }: { selected: NonNullable<HistoryRead['selected']> }) {
  if (selected.state !== 'ready') return <p role="status">{m.moderation_history_receipt_unavailable()}</p>;
  const decision = selected.decision;
  const context = decision.targetContext;
  return (
    <section aria-labelledby="history-receipt-heading" className="min-w-0 space-y-3">
      <h3 id="history-receipt-heading" className="text-lg font-semibold">
        {m.moderation_history_receipt()}
      </h3>
      {decision.appeal ? (
        <div className="space-y-1 border-s-2 ps-3">
          <p className="font-semibold">{appealOutcome(decision.appeal)}</p>
          {decision.appeal.resolvedAt ? (
            <p className="text-sm text-muted-foreground">
              {m.decision_resolved_label()} {time(decision.appeal.resolvedAt)}
            </p>
          ) : null}
          {decision.appeal.statement ? (
            <p className="whitespace-pre-wrap" dir="auto">
              {decision.appeal.statement}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="font-medium">
        {decision.revisionId ? m.modversion_restricted() : m.moderation_history_takedown()} ·{' '}
        <span className="sr-only">{m.moderation_history_time()} </span>
        {time(decision.decidedAt)}
      </p>
      <RevisionScope decision={decision} />
      <dl className="space-y-2">
        <div>
          <dt className="text-sm text-muted-foreground">{reportTargetKind(decision.targetKind)}</dt>
          <dd>
            <ResourceIdentifier label={reportTargetKind(decision.targetKind)} value={decision.targetId} />{' '}
          </dd>
        </div>
        <div>
          <dt>{m.moderation_reason_label()}</dt>
          <dd className="whitespace-pre-wrap break-words" dir="auto">
            {decision.statement || m.moderation_history_reason_unavailable()}
          </dd>
        </div>
      </dl>
      {context.state === 'available' && context.kind === 'thread' ? (
        <a
          className={`${control} underline`}
          href={threadLocation(
            getLocale(),
            { id: context.threadId, title: context.threadTitle },
            undefined,
            context.postId ?? undefined,
          )}
        >
          {m.moderation_current_target_label()}
        </a>
      ) : (
        <p role="status">
          {context.state === 'concealed' ? m.moderation_target_withheld() : m.moderation_target_unavailable()}
        </p>
      )}
      <ModerationReference
        label={m.moderation_workbench_case_reference()}
        fields={[
          { label: m.moderation_case_details_decision_id(), value: decision.id },
          ...(decision.appeal ? [{ label: m.moderation_case_details_appeal_id(), value: decision.appeal.id }] : []),
        ]}
      />
    </section>
  );
}

export function WorkbenchHistory({
  page,
  search,
  onSearch,
  onReturn,
  onRetry,
  windows,
  onMove,
  onClose,
}: {
  windows?: WorkbenchWindowView | undefined;
  onMove?:
    | ((
        move: WorkbenchWindowMove | 'retry',
        source?: HTMLButtonElement,
        keyboard?: boolean,
        targetPage?: number,
      ) => void)
    | undefined;
  onClose?: ((source: HTMLButtonElement, keyboard: boolean) => void) | undefined;
  page: HistoryRead;
  search: WorkbenchSearch;
  onSearch: (search: WorkbenchSearch) => void;
  onReturn: () => void;
  onRetry?: () => void;
}) {
  const filterId = useId();
  function move(kind: WorkbenchWindowMove | 'retry', event: WindowClick, targetPage?: number) {
    onMove?.(kind, event.currentTarget, event.detail === 0, targetPage);
  }
  const restart = () => onSearch(workbenchSearch({ ...search, historyCursor: undefined, historyDecision: undefined }));
  const status =
    page.state === 'denied'
      ? m.moderation_workbench_denied()
      : page.state === 'stale'
        ? m.moderation_workbench_stale()
        : m.moderation_workbench_history_unavailable();
  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <p className="max-w-prose text-muted-foreground">{m.moderation_history_private()}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className={control} onClick={onReturn}>
          {m.moderation_workbench_history_return()}
        </Button>
        {page.state === 'stale' ? (
          <Button
            type="button"
            variant="outline"
            className={control}
            onClick={(event) => (onMove ? move('first', event) : restart())}
          >
            {m.moderation_queue_restart()}
          </Button>
        ) : page.state === 'unavailable' && onRetry ? (
          <Button
            data-workbench-retry
            type="button"
            variant="outline"
            className={control}
            onClick={(event) => (onMove ? move('retry', event) : onRetry?.())}
          >
            {m.moderation_queue_retry()}
          </Button>
        ) : null}
      </div>
      {windows && page.state !== 'denied' && page.state !== 'stale' ? (
        <WorkbenchWindowNavigation
          label={m.moderation_workbench_history()}
          windows={windows}
          hasNext={Boolean(page.state === 'ready' && page.next && !search.historyDecision)}
          onMove={move}
        />
      ) : null}
      {page.state !== 'ready' ? <p role={page.state === 'denied' ? 'status' : 'alert'}>{status}</p> : null}
      {page.state === 'ready' && search.historyDecision ? (
        <div className="space-y-3">
          <SelectedReceipt selected={page.selected ?? { state: 'unavailable' }} />
          <Button
            type="button"
            variant="outline"
            className={control}
            onClick={(event) =>
              onClose
                ? onClose(event.currentTarget, event.detail === 0)
                : onSearch(workbenchSearch({ ...search, historyDecision: undefined }))
            }
          >
            {m.moderation_history_close_receipt()}
          </Button>
          {page.selected?.state !== 'ready' && onRetry ? (
            <Button type="button" variant="outline" className={control} onClick={onRetry}>
              {m.moderation_queue_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {page.state === 'ready' && !(search.historyDecision && page.selected?.state === 'ready') ? (
        <>
          <Field className="grid max-w-sm gap-1">
            <FieldLabel htmlFor={`${filterId}-kind`}>{m.moderation_workbench_triage_target_kind()}</FieldLabel>
            <Select
              items={[
                { value: 'all', label: m.moderation_filter_all_kinds() },
                { value: 'board', label: m.moderation_history_board() },
                { value: 'thread', label: m.moderation_history_thread() },
                { value: 'post', label: m.moderation_history_post() },
              ]}
              value={search.historyTargetKind ?? 'all'}
              onValueChange={(value) =>
                onSearch(
                  workbenchSearch({
                    ...search,
                    historyTargetKind: value!,
                    historyCursor: undefined,
                    historyDecision: undefined,
                  }),
                )
              }
            >
              <SelectTrigger id={`${filterId}-kind`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">{m.moderation_filter_all_kinds()}</SelectItem>
                  <SelectItem value="board">{m.moderation_history_board()}</SelectItem>
                  <SelectItem value="thread">{m.moderation_history_thread()}</SelectItem>
                  <SelectItem value="post">{m.moderation_history_post()}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {page.entries.length === 0 ? (
            <p role="status">{page.next ? m.moderation_workbench_empty_next() : m.moderation_history_empty()}</p>
          ) : (
            <ol className="min-w-0 divide-y divide-border">
              {page.entries.map((entry) => (
                <li key={entry.id} className="min-w-0 space-y-2 py-4">
                  {entry.appeal ? <p className="font-semibold">{appealOutcome(entry.appeal)}</p> : null}
                  <p className="font-medium">
                    {entry.revisionId ? m.modversion_restricted() : m.moderation_history_takedown()} ·{' '}
                    {time(entry.decidedAt)}
                  </p>
                  <p>
                    {entry.targetKind === 'board'
                      ? m.moderation_history_board()
                      : entry.targetKind === 'thread'
                        ? m.moderation_history_thread()
                        : m.moderation_history_post()}{' '}
                    <ResourceIdentifier value={entry.targetId} label={reportTargetKind(entry.targetKind)} />
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {entry.history.decider === 'retired'
                      ? m.moderation_history_actor_retired()
                      : m.moderation_history_actor_withheld()}
                  </p>
                  <p className="whitespace-pre-wrap break-words" dir="auto">
                    {entry.history.reasonState === 'retired'
                      ? m.moderation_history_reason_retired()
                      : entry.statement || m.moderation_history_reason_empty()}
                  </p>
                  <p className="text-sm text-muted-foreground">{m.moderation_history_target_unavailable()}</p>
                  {entry.history.receipt === 'permitted' ? (
                    <Button
                      type="button"
                      className={control}
                      variant="outline"
                      data-history-receipt={entry.id}
                      aria-expanded={search.historyDecision === entry.id}
                      onClick={() => onSearch(workbenchSearch({ ...search, historyDecision: entry.id }))}
                    >
                      {m.moderation_history_open_receipt()}
                    </Button>
                  ) : (
                    <p className="text-sm">{m.moderation_history_receipt_unavailable()}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
          {!windows && !search.historyDecision ? (
            <VisitedPageNavigation
              current={search.historyCursor}
              offered={page.next}
              section={m.moderation_workbench_history()}
              onSelect={(cursor, movement, currentTarget, keyboard) =>
                onMove
                  ? move(movement, { currentTarget, detail: keyboard ? 0 : 1 })
                  : onSearch(workbenchSearch({ ...search, historyCursor: cursor, historyDecision: undefined }))
              }
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
