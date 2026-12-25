import { Assignment } from '../triage-panel';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useId, useRef, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { realmHomePath } from '../../community/realm-destination';
import { PageHeading } from '../../shell/page-heading';
import type { ReportsBulkAction } from '../reports-bulk-action';
import type { ReportQueueAction } from '../reports-view-action';
import { WorkbenchAppeal } from '../workbench-appeal';
import { returnFromWorkbenchHistory, WorkbenchHistory } from '../workbench-history';
import { WorkbenchReportSelect, WorkbenchSelection } from '../workbench-selection';
import { WorkbenchTriageCase, workbenchTriageIdentity } from '../workbench-triage';
import { ModerationScope, moderationControl, moderationLink } from '../presentation';
import { BoardReturn, boardLabel } from '../board-moderation-header';
import { WorkbenchNavigation, queueLabel } from './navigation';
import {
  workbenchDirectorySearch,
  workbenchCaseHref,
  workbenchQueueHref,
  workbenchReadKey,
  workbenchScope,
  workbenchSearch,
  workbenchWithoutContinuation,
  type WorkbenchSearch,
} from './scope';
import { useDirectoryTitle } from './directory-visit';
import type { ReadMore } from './directory-list';
import { ModerationDirectory } from './directory-view';
import { ManualModerationScope } from './manual-scope';
import { workbenchQueueScope, type WorkbenchCase, type WorkbenchCaseReference, type WorkbenchRead } from './read';
import { relatedReportAnchors } from './related-reports';
import { RelatedReports } from './related-reports-view';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { reportReviewDepartureMessages, reportReviewNavigationContext } from '../reports-bulk-controls';
import type { WorkbenchWindowMove, WorkbenchWindowRetry, WorkbenchWindowView } from './window-history';
import { WorkbenchWindowNavigation } from './window-navigation';

const control = moderationControl;

export type WorkbenchCaseActivation = WorkbenchCaseReference & { relatedAnchorId?: string };

export type WorkbenchViewProps = {
  page: Pick<WorkbenchRead, 'state' | 'realms' | 'realmsNext' | 'boards' | 'boardsNext' | 'cases' | 'next' | 'search'> &
    Partial<
      Pick<
        WorkbenchRead,
        | 'readerOrigin'
        | 'readKey'
        | 'generation'
        | 'reports'
        | 'appeals'
        | 'selectedTarget'
        | 'selectedAppeal'
        | 'nativeSession'
        | 'directory'
        | 'history'
      >
    >;
  onSearch: (search: WorkbenchSearch) => void;
  readMore?: ReadMore;
  onRetry?: (event?: MouseEvent<HTMLButtonElement>) => void;
  onRestart?: () => void;
  selection?: ReportsBulkAction;
  onAction?: ReportQueueAction;
  onRefresh?: () => Promise<void>;
  isCurrent?: () => boolean;
  onUnresolvedAppealChange?: (unresolved: boolean) => void;
  refreshBlocked?: boolean;
  historyWindow?: WorkbenchWindowView;
  onHistoryMove?: (move: WorkbenchWindowMove | 'retry', source?: HTMLButtonElement, keyboard?: boolean) => void;
  onHistoryClose?: (source: HTMLButtonElement, keyboard: boolean) => void;
  queueWindow?: WorkbenchWindowView;
  retryWindow?: WorkbenchWindowRetry;
  onWindowMove?: (move: WorkbenchWindowMove, source?: HTMLButtonElement, keyboard?: boolean) => void;
  onRetryWindow?: (source?: HTMLButtonElement, keyboard?: boolean) => void;
  onOpenCase?: (item: WorkbenchCaseActivation, href: string, source?: HTMLAnchorElement, keyboard?: boolean) => void;
  onReturnAppeal?: (appealId: string, source: HTMLAnchorElement, event: MouseEvent<HTMLAnchorElement>) => void;
};

function CaseRow({
  item,
  viewer,
  search,
  identity,
  selection,
  number,
  showRelated,
  isCurrent,
  onOpenCase,
  requestDeparture,
}: {
  item: WorkbenchCase;
  viewer?: string | undefined;
  search: WorkbenchSearch;
  identity: string;
  selection?: ReportsBulkAction;
  number: number;
  showRelated: boolean;
  isCurrent?: () => boolean;
  onOpenCase?: WorkbenchViewProps['onOpenCase'];
  requestDeparture: (proceed: () => void) => void;
}) {
  const scope = workbenchQueueScope(search);
  if (!scope) return null;
  const caseLink = (record: WorkbenchCaseActivation) => {
    const href = localizeHref(workbenchCaseHref(record, search));
    return (
      <a
        aria-label={
          record.relatedAnchorId
            ? m.moderation_workbench_related_case({ id: record.id })
            : m.moderation_workbench_open_case({ id: record.id })
        }
        className={buttonVariants({ variant: 'outline', className: `${control} text-center lg:self-start` })}
        href={href}
        onClick={(event) => {
          if (isCurrent && !isCurrent()) event.preventDefault();
          else if (
            onOpenCase &&
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey
          ) {
            event.preventDefault();
            const source = event.currentTarget;
            const keyboard = event.detail === 0 && source.ownerDocument.activeElement === source;
            requestDeparture(() => onOpenCase(record, href, source, keyboard));
          }
        }}
        {...(record.kind === 'appeal' ? { 'data-workbench-appeal-activator': encodeURIComponent(record.id) } : {})}
        {...(record.kind === 'report' && !record.relatedAnchorId
          ? { 'data-workbench-report-activator': encodeURIComponent(record.id) }
          : {})}
      >
        {m.moderation_case_open()}
      </a>
    );
  };
  return (
    <li
      id={item.kind === 'report' ? `workbench-case-${encodeURIComponent(item.id)}` : undefined}
      className="min-w-0 space-y-1 py-4"
    >
      <WorkbenchTriageCase item={item} identity={identity} action={caseLink(item)}>
        {selection && item.kind === 'report' ? (
          <WorkbenchReportSelect controller={selection} reportId={item.id} number={number} />
        ) : null}
        {item.kind === 'report' && item.outcome === null ? <Assignment state={item.triage} viewer={viewer} /> : null}
      </WorkbenchTriageCase>
      {showRelated && (scope.kind === 'board' || scope.kind === 'container') ? (
        <RelatedReports
          reportId={item.id}
          search={search}
          {...(isCurrent ? { isCurrent } : {})}
          caseLink={(id) => caseLink({ kind: 'report', id, relatedAnchorId: item.id })}
        />
      ) : null}
    </li>
  );
}

export function WorkbenchView({
  page,
  readMore,
  onSearch,
  onRetry,
  onRestart,
  selection,
  onAction,
  onRefresh,
  isCurrent,
  onUnresolvedAppealChange,
  refreshBlocked,
  historyWindow,
  onHistoryMove,
  onHistoryClose,
  queueWindow,
  retryWindow,
  onWindowMove,
  onRetryWindow,
  onOpenCase,
  onReturnAppeal,
}: WorkbenchViewProps) {
  const filterId = useId();
  const router = useRouter({ warn: false });
  const departure = useAuthoringDeparture(
    false,
    false,
    'workbench-queue-navigation',
    undefined,
    undefined,
    undefined,
    reportReviewDepartureMessages(),
    reportReviewNavigationContext,
  );
  const search = page.search;
  const identity = workbenchTriageIdentity(page);
  const scope = workbenchScope(search);
  const queueScope = workbenchQueueScope(search);
  const boardId = scope.kind === 'board' ? scope.boardId : undefined;
  const unsupported = scope.kind === 'catalogue' && search.queue === 'appeals';
  const admitted = !unsupported && page.state === 'ready' && isCurrent?.() !== false;
  const title = useDirectoryTitle(admitted ? search : undefined);
  const place = boardId ?? (queueScope?.kind === 'container' ? queueScope.target.id : undefined);
  // The destination checks its own permissions, including for reports-only moderators.
  const realmModerationHref =
    admitted && queueScope?.kind === 'container' && page.readKey === workbenchReadKey(search)
      ? localizeHref(`${realmHomePath(queueScope.target.id)}/manage?section=moderation`)
      : undefined;
  const headingId = search.history ? 'workbench-history-heading' : `workbench-queue-${search.queue}`;
  const navigate = (event: MouseEvent<HTMLAnchorElement>, href: string, next?: WorkbenchSearch) => {
    if (isCurrent?.() === false) {
      event.preventDefault();
      return;
    }
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (!next && !router) return;
    event.preventDefault();
    departure.requestNavigation(() => {
      if (isCurrent?.() === false) return;
      if (next) onSearch(next);
      else void router.navigate({ href });
    });
  };
  const changeSearch = (next: WorkbenchSearch) =>
    departure.requestNavigation(() => {
      if (isCurrent?.() !== false) onSearch(next);
    });
  const directory = scope.kind === 'realm' ? workbenchSearch({}) : workbenchDirectorySearch(search);
  const directoryHref = localizeHref(workbenchQueueHref(directory));
  const directoryReturn = (
    <a
      href={directoryHref}
      className={buttonVariants({ variant: 'outline', className: control })}
      onClick={(event) => navigate(event, directoryHref, directory)}
    >
      {m.moderation_directory_return()}
    </a>
  );
  const next = page.next;
  const isWindowQueue =
    !search.history &&
    !search.case &&
    (queueScope?.kind === 'board' || queueScope?.kind === 'container') &&
    (search.queue === 'reports' || search.queue === 'resolved');
  const windowControls = isWindowQueue && !!onWindowMove;
  const usesCursorPaging = search.queue === 'appeals' || scope.kind === 'catalogue';
  const showFirst = usesCursorPaging && Boolean(search.cursor);
  const related = isWindowQueue && page.state === 'ready' ? relatedReportAnchors(page.cases) : undefined;
  const leaveFor = (
    event: MouseEvent<HTMLButtonElement>,
    proceed: (source: HTMLButtonElement, keyboard: boolean) => void,
  ) => {
    const source = event.currentTarget;
    const keyboard = event.detail === 0 && source.ownerDocument.activeElement === source;
    departure.requestNavigation(() => proceed(source, keyboard));
  };
  const queueNavigation = (
    <WorkbenchWindowNavigation
      label={m.moderation_workbench_heading()}
      windows={queueWindow}
      hasNext={page.state === 'ready' && Boolean(next)}
      bordered
      onMove={(move, event) => leaveFor(event, (source, keyboard) => onWindowMove?.(move, source, keyboard))}
      onRetry={onRetryWindow ? (event) => leaveFor(event, onRetryWindow) : undefined}
    />
  );
  const queueHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (admitted && search.historyReturn) queueHeading.current?.focus();
  }, [admitted, search.historyReturn, search.queue]);
  const status =
    page.state === 'denied'
      ? m.moderation_workbench_denied()
      : page.state === 'unavailable'
        ? m.moderation_workbench_unavailable()
        : page.state === 'stale'
          ? m.moderation_workbench_stale()
          : null;
  return (
    <article
      tabIndex={-1}
      data-workbench-frame=""
      className="mx-auto w-full min-w-0 max-w-5xl space-y-5 text-foreground [overflow-wrap:anywhere]"
    >
      <header className="min-w-0 space-y-3 border-b pb-4">
        {search.directory && queueScope && admitted ? (
          <a
            href={directoryHref}
            className={moderationLink}
            onClick={(event) => navigate(event, directoryHref, directory)}
          >
            <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
            {m.moderation_directory_return()}
          </a>
        ) : realmModerationHref ? (
          <a
            className={moderationLink}
            href={realmModerationHref}
            onClick={(event) => navigate(event, realmModerationHref)}
          >
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            {m.rw_insights_manage()}
          </a>
        ) : place ? (
          <BoardReturn boardId={place} onNavigate={navigate} />
        ) : null}
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          {queueScope ? (
            <>
              <PageHeading
                ref={queueHeading}
                id={headingId}
                tabIndex={-1}
                {...(isWindowQueue ? { 'data-workbench-current-queue': '' } : {})}
              >
                {search.history ? m.moderation_workbench_history() : queueLabel(search.queue)}
              </PageHeading>
              <div className="min-w-0 sm:max-w-sm">
                <ModerationScope
                  compact
                  kind={queueScope.kind === 'container' ? queueScope.target.kind : queueScope.kind}
                  {...(place ? { id: place } : {})}
                  {...(boardId
                    ? {
                        label: boardLabel(
                          boardId,
                          admitted ? (title ?? page.boards.find((board) => board.id === boardId)?.title) : null,
                        ),
                      }
                    : {})}
                />
              </div>
            </>
          ) : (
            <>
              <PageHeading>{m.moderation_workbench_heading()}</PageHeading>
              {page.state === 'ready' ? (
                <ManualModerationScope search={search} onSearch={onSearch} {...(isCurrent ? { isCurrent } : {})} />
              ) : null}
            </>
          )}
        </div>
      </header>
      {queueScope && admitted ? <WorkbenchNavigation scope={queueScope} search={search} navigate={navigate} /> : null}
      {status && !search.history && !unsupported ? (
        <p
          role={page.state === 'unavailable' || page.state === 'stale' ? 'alert' : 'status'}
          className="rounded-lg border border-border bg-muted/30 p-4 text-muted-foreground"
        >
          {status}
        </p>
      ) : null}
      {unsupported ? (
        <p role="status" className="text-muted-foreground">
          {m.moderation_workbench_catalogue_appeals()}
        </p>
      ) : null}
      {!search.history &&
      !unsupported &&
      page.state === 'unavailable' &&
      onRetry &&
      !(windowControls && queueWindow?.retry) ? (
        <Button data-workbench-retry type="button" className={control} onClick={onRetry}>
          {m.moderation_queue_retry()}
        </Button>
      ) : null}
      {!search.history && page.state === 'stale' && !windowControls ? (
        <Button type="button" className={control} onClick={() => changeSearch(workbenchWithoutContinuation(search))}>
          {m.moderation_queue_restart()}
        </Button>
      ) : null}
      {(queueScope || (scope.kind === 'realm' && page.state !== 'ready')) &&
      !admitted &&
      !search.history &&
      isCurrent?.() !== false ? (
        <div>{directoryReturn}</div>
      ) : null}
      {page.state === 'ready' && (scope.kind === 'none' || scope.kind === 'realm') ? (
        <div className="min-w-0 space-y-3">
          {scope.kind === 'realm' ? directoryReturn : null}
          <div className="min-w-0">
            <ModerationDirectory
              page={page.directory}
              {...(readMore ? { readMore } : {})}
              search={search}
              onSearch={onSearch}
              {...(onRetry ? { onRetry } : {})}
              {...(isCurrent ? { isCurrent } : {})}
            />
          </div>
        </div>
      ) : null}
      {(admitted || (search.history && page.state !== 'ready')) && queueScope ? (
        <section className="min-w-0 space-y-5" aria-labelledby={headingId}>
          {admitted && !search.history && !search.case && scope.kind !== 'catalogue' ? (
            <div className="flex min-w-0 flex-wrap items-end gap-3 sm:gap-5">
              {scope.kind === 'board' ? (
                <div
                  role="group"
                  className="flex min-w-0 flex-wrap gap-1 self-start sm:self-end rounded-lg bg-muted/40 p-1"
                  aria-label={m.moderation_scope_label()}
                >
                  {(['discussion', 'review'] as const).map((kind) => (
                    <Button
                      key={kind}
                      type="button"
                      className="ui-control"
                      variant={(search.publicationKind ?? 'discussion') === kind ? 'secondary' : 'ghost'}
                      aria-pressed={(search.publicationKind ?? 'discussion') === kind}
                      onClick={() =>
                        (search.publicationKind ?? 'discussion') !== kind &&
                        changeSearch(
                          workbenchSearch({ ...workbenchWithoutContinuation(search), publicationKind: kind }),
                        )
                      }
                    >
                      {kind === 'discussion' ? m.board_directory_discussion() : m.realm_board_purpose_reviews()}
                    </Button>
                  ))}
                </div>
              ) : null}
              {search.queue !== 'appeals' ? (
                <fieldset className="flex min-w-0 flex-1 basis-64 flex-wrap gap-3">
                  <legend className="sr-only">{m.moderation_filter_label()}</legend>
                  {queueScope.kind === 'board' ? (
                    <Field className="min-w-0 max-w-xs flex-1 basis-28 space-y-1 text-sm">
                      <FieldLabel htmlFor={`${filterId}-kind`}>{m.moderation_filter_kind()}</FieldLabel>
                      <Select
                        items={[
                          { value: 'all', label: m.moderation_filter_all_kinds() },
                          { value: 'thread', label: m.moderation_queue_thread() },
                          { value: 'post', label: m.moderation_queue_post() },
                        ]}
                        value={search.targetKind}
                        onValueChange={(value) =>
                          changeSearch(
                            workbenchSearch({
                              ...workbenchWithoutContinuation(search),
                              targetKind: value!,
                            }),
                          )
                        }
                      >
                        <SelectTrigger id={`${filterId}-kind`} className="w-full min-w-0 max-w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="all">{m.moderation_filter_all_kinds()}</SelectItem>
                            <SelectItem value="thread">{m.moderation_queue_thread()}</SelectItem>
                            <SelectItem value="post">{m.moderation_queue_post()}</SelectItem>
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : null}
                  <Field className="min-w-0 max-w-xs flex-1 basis-28 space-y-1 text-sm">
                    <FieldLabel htmlFor={`${filterId}-order`}>{m.moderation_filter_order()}</FieldLabel>
                    <Select
                      items={[
                        { value: 'newest', label: m.moderation_filter_newest() },
                        { value: 'oldest', label: m.moderation_filter_oldest() },
                      ]}
                      value={search.order}
                      onValueChange={(value) =>
                        changeSearch(workbenchSearch({ ...workbenchWithoutContinuation(search), order: value! }))
                      }
                    >
                      <SelectTrigger id={`${filterId}-order`} className="w-full min-w-0 max-w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="newest">{m.moderation_filter_newest()}</SelectItem>
                          <SelectItem value="oldest">{m.moderation_filter_oldest()}</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                </fieldset>
              ) : null}
            </div>
          ) : null}
          {!search.history && search.queue === 'reports' ? (
            <div role="group" aria-label={m.staff_triage_team()} className="flex min-w-0 flex-wrap gap-2">
              {(
                [
                  ['all', m.staff_triage_all()],
                  ['urgent', m.staff_triage_urgent()],
                  ['unassigned', m.staff_triage_unassigned()],
                  ['mine', m.staff_triage_mine()],
                ] as const
              ).map(([value, label]) => {
                const selected = (search.triage ?? 'all') === value;
                return (
                  <Button
                    key={value}
                    type="button"
                    variant={selected ? 'secondary' : 'outline'}
                    className={control}
                    aria-pressed={selected}
                    onClick={() => {
                      if (!selected)
                        changeSearch(workbenchSearch({ ...workbenchWithoutContinuation(search), triage: value }));
                    }}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
          ) : null}
          {!search.history && !search.case && usesCursorPaging && onRefresh ? (
            <Button
              type="button"
              className={control}
              variant="outline"
              disabled={refreshBlocked}
              onClick={() => void onRefresh()}
            >
              {m.moderation_queue_refresh()}
            </Button>
          ) : null}
          {search.history && scope.kind === 'board' ? (
            <WorkbenchHistory
              page={page.history ?? { state: page.state, entries: [], next: null }}
              search={search}
              windows={historyWindow}
              onMove={onHistoryMove}
              onClose={onHistoryClose}
              onSearch={onSearch}
              onReturn={() => onSearch(returnFromWorkbenchHistory(search))}
              {...(onRetry ? { onRetry } : {})}
            />
          ) : search.queue === 'appeals' && search.case && queueScope?.kind === 'board' ? (
            <div className="space-y-4">
              <WorkbenchAppeal
                appealId={search.case}
                {...(page.nativeSession ? { nativeSession: page.nativeSession } : {})}
                page={{
                  state: page.state,
                  appeals: page.appeals ?? [],
                  ...(page.selectedAppeal ? { selectedAppeal: page.selectedAppeal } : {}),
                }}
                queueHref={localizeHref(workbenchQueueHref(workbenchSearch({ ...search, case: '' })))}
                {...(isCurrent ? { isCurrent } : {})}
                {...(onRetry ? { onRetry } : {})}
                {...(onRestart ? { onRestart } : {})}
                {...(onReturnAppeal ? { onReturn: onReturnAppeal } : {})}
                {...(onUnresolvedAppealChange ? { onUnresolvedChange: onUnresolvedAppealChange } : {})}
              />
              {onRefresh ? (
                <Button
                  className={control}
                  variant="outline"
                  disabled={refreshBlocked}
                  onClick={() => void onRefresh()}
                >
                  {m.moderation_queue_refresh()}
                </Button>
              ) : null}
              {refreshBlocked ? <p role="status">{m.moderation_appeals_refresh_blocked()}</p> : null}
            </div>
          ) : page.cases.length === 0 ? (
            <p role="status" className="text-muted-foreground">
              {next ? m.moderation_workbench_empty_next() : m.moderation_workbench_empty()}
            </p>
          ) : (
            <>
              {page.cases.length > 1 ? (
                <p className="hidden text-xs text-muted-foreground md:pointer-fine:block">{m.staff_triage_keys()}</p>
              ) : null}
              <ul
                key={identity}
                className="min-w-0 divide-y divide-border"
                onKeyDown={(event) => {
                  if (
                    event.altKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey ||
                    event.defaultPrevented ||
                    !(event.target instanceof HTMLAnchorElement) ||
                    isCurrent?.() === false
                  )
                    return;
                  const links = [
                    ...event.currentTarget.querySelectorAll<HTMLAnchorElement>(
                      '[data-workbench-report-activator], [data-workbench-appeal-activator]',
                    ),
                  ];
                  const index = links.indexOf(event.target);
                  if (index < 0) return;
                  const direction =
                    event.key === 'ArrowDown' || event.key === 'j'
                      ? 1
                      : event.key === 'ArrowUp' || event.key === 'k'
                        ? -1
                        : 0;
                  if (!direction) return;
                  event.preventDefault();
                  links[index + direction]?.focus();
                }}
              >
                {page.cases.map((item, index) => (
                  <CaseRow
                    key={`${item.kind}:${item.id}`}
                    item={item}
                    viewer={page.readerOrigin?.subject}
                    search={search}
                    identity={identity}
                    number={index + 1}
                    showRelated={related?.has(item.id) ?? false}
                    {...(selection && boardId ? { selection } : {})}
                    {...(isCurrent ? { isCurrent } : {})}
                    {...(onOpenCase ? { onOpenCase } : {})}
                    requestDeparture={departure.requestNavigation}
                  />
                ))}
              </ul>
              {selection &&
              boardId &&
              onAction &&
              search.queue === 'reports' &&
              page.reports?.some((report) => report.outcome === null) ? (
                <WorkbenchSelection
                  controller={selection}
                  boardId={boardId}
                  onAction={onAction}
                  {...(onRefresh ? { onRefresh } : {})}
                />
              ) : null}
            </>
          )}
          {windowControls ? (
            <>
              {queueNavigation}
              <p role="status" className="sr-only">
                {m.moderation_workbench_window_loaded()}
              </p>
            </>
          ) : null}
          {!search.history && !search.case && !windowControls && (showFirst || next) ? (
            <div className="flex flex-wrap gap-2 border-t pt-4">
              {showFirst ? (
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  disabled={refreshBlocked}
                  onClick={() => changeSearch(workbenchWithoutContinuation(search))}
                >
                  {m.moderation_workbench_first()}
                </Button>
              ) : null}
              {next ? (
                <Button
                  type="button"
                  className={control}
                  onClick={() => changeSearch(workbenchSearch({ ...search, cursor: next }))}
                >
                  {m.threads_next_page()}
                </Button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
      {windowControls && page.state !== 'ready' && !search.history && queueWindow ? queueNavigation : null}
    </article>
  );
}

export function WorkbenchPreparing() {
  return (
    <article className="mx-auto w-full min-w-0 max-w-4xl space-y-6">
      <PageHeading>{m.moderation_workbench_heading()}</PageHeading>
      <p role="status" className="text-muted-foreground">
        {m.moderation_workbench_preparing()}
      </p>
    </article>
  );
}
