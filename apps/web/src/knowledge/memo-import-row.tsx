import { ResourceDetailsDialog } from '../resource-details';
import { useId, useLayoutEffect, useRef } from 'react';
import { Check, Eye, Pin } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { memoCapturedAt } from './memo';
import { memoDate } from './memo-list';
import { MemoLabels, MemoOrganizationEditor, organize, pendingTag } from './memo-organization';
import { JournalTime } from './memo-import-dates';
import { sourceLine, type ImportIssue, type ImportRow } from './memo-import-preview';
import type { MemoImportVisit } from './memo-import-visit';
import { knowledgeControl } from './workspace';

export function issueText(issue: ImportIssue) {
  switch (issue) {
    case 'flomo':
      return m.notes_import_flomo_invalid();
    case 'flomoLimit':
      return m.notes_import_flomo_limit();
    case 'withdrawn':
      return m.notes_import_flomo_withdrawn();
    case 'browser':
      return m.notes_import_browser_invalid();
    case 'invalid':
      return m.notes_import_invalid();
    case 'limit':
      return m.notes_import_limit();
    case 'pair':
      return m.notes_import_pair();
    case 'empty':
      return m.notes_import_empty();
  }
}

export function ReviewedRow({
  row,
  visit,
  locale,
  locked,
  canRead,
  open,
  toggle,
}: {
  row: ImportRow;
  visit: MemoImportVisit;
  locale: string;
  locked: boolean;
  canRead: boolean;
  open: boolean;
  toggle: () => void;
}) {
  const id = useId();
  const preview = useRef<HTMLButtonElement>(null);
  const comparison = useRef<HTMLDivElement>(null);
  const state = visit.snapshot();
  const result = state.results.get(row.number);
  const saved = state.saved.get(row.number);
  const prior = state.recorded.get(row.number);
  const verified = (prior ?? saved)?.verified;
  const skipped = state.skipped.has(row.number);
  const copy = prior
    ? { source: !row.browser && !!prior.addedLine, titles: !!row.browser && !!prior.addedLine }
    : visit.copy(row);
  const edit = state.edits.get(row.number);
  const labels = saved
    ? copy.organization
    : copy.organization === null
      ? edit?.draft
      : (copy.organization ?? row.organization);
  const clock = state.clocks.get(row.number);
  const date = saved && !clock ? copy.originalCapturedAt : row.created;
  const match = row.duplicate ?? row.repeatedBy;
  const matches = !saved && !prior ? state.comparison?.matches.get(row.number) : undefined;
  const candidate = matches?.current;
  const check = candidate?.check;
  const different = check === 'different' || check === 'tasks' || check === 'markers';
  const verdict =
    check &&
    {
      same: m.notes_import_same(),
      tasks: m.notes_import_task_difference(),
      markers: m.notes_import_markers(),
      titled: m.notes_import_titled(),
      appended: m.notes_import_appended(),
      different: m.notes_import_different(),
      changed: m.notes_import_changed(),
      unavailable: m.notes_import_compare_failed(),
    }[check];
  useLayoutEffect(() => {
    if (check || verified) comparison.current?.scrollIntoView({ block: 'nearest' });
  }, [check, matches?.position, matches?.resume, verified]);
  const warnings = [
    row.issue && (row.issue === 'flomo' ? m.notes_import_flomo_row() : issueText(row.issue)),
    prior &&
      (verified === 'changed'
        ? m.notes_import_saved_changed()
        : verified === 'markers'
          ? m.notes_import_markers()
          : verified === 'same'
            ? m.notes_import_verified()
            : m.notes_import_record_copy()),
    result === 'review' && !skipped && m.notes_import_record_pending(),
    match &&
      (row.tasks || state.review?.rows[match - 1]?.tasks
        ? m.notes_import_task_repeat({ number: match })
        : m.notes_import_duplicate({ number: match })),
    row.preview && row.orderedMarkers && m.notes_import_numbered_tasks(),
    matches &&
      (verdict || m.notes_import_possible()) +
        (matches.total > 1 ? ' (' + matches.position + '/' + matches.total + ')' : ''),
    row.browser?.titleOnly && m.notes_import_title_only(),
    row.archived && m.notes_import_archived(),
    row.reply && m.notes_import_comment(),
    row.attachment && row.issue !== 'empty' && m.notes_import_attachment(),
    row.literal && m.notes_import_literal(),
    !saved && row.invalidDate && (state.review?.flomo ? m.notes_import_flomo_clock() : m.notes_import_bad_date()),
    !saved && row.invalidPin && m.notes_import_bad_pin(),
    !saved && row.omittedTags && m.notes_import_tag_skips({ count: row.omittedTags.count }),
    copy.organization === null && m.notes_workspace_tag_error(),
  ].filter(Boolean);
  const title = m.notes_import_preview({ number: row.number });
  const choice = (
    <span className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
      {row.preview && (
        <bdi className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">
          {row.preview.excerpt || m.knowledge_memo_body()}
        </bdi>
      )}
      <span className="block text-xs font-normal text-muted-foreground">
        {row.number}. <bdi>{row.browser?.title || row.name}</bdi>
        {row.wallClock && (!saved || copy.source || clock) && <bdi> · {row.wallClock}</bdi>}
        {date && (
          <>
            {' '}
            ·{' '}
            <time className={copy.originalCapturedAt ? 'font-medium text-foreground' : undefined} dateTime={date}>
              {m.notes_original_date({ date: memoDate(date, locale) })}
            </time>
          </>
        )}
      </span>
      {clock && <JournalTime choice={clock} locale={locale} />}
      {row.wallClock && !clock && !prior && (saved || state.selected.has(row.number)) && (
        <span className="block text-xs font-normal text-muted-foreground">{m.notes_import_clock_default()}</span>
      )}
      {row.preview && row.tasks && verified !== 'markers' && (
        <span className="block text-xs font-medium">
          {m.notes_import_tasks({ checked: row.tasks.checked, total: row.tasks.total })}
        </span>
      )}
      {labels && (labels.pinned || labels.tags.length > 0) && (
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {labels.pinned && (
            <Pin
              aria-label={m.notes_workspace_pinned()}
              className={copy.organization ? 'size-3.5 fill-current text-primary' : 'size-3.5'}
            />
          )}
          {labels.tags.slice(0, 2).map((label) => (
            <bdi
              className={
                copy.organization
                  ? 'max-w-32 truncate rounded-md bg-muted px-1.5 py-0.5 text-foreground'
                  : 'max-w-32 truncate'
              }
              key={label}
            >
              {label}
            </bdi>
          ))}
          {labels.tags.length > 2 && <span>+{labels.tags.length - 2}</span>}
        </span>
      )}
      {warnings.length > 0 && <span className="block text-xs font-normal leading-relaxed">{warnings.join(' · ')}</span>}
    </span>
  );
  return (
    <li className="min-w-0 scroll-mb-40 py-1">
      <div className="flex min-w-0 items-center gap-1">
        {row.preview && !prior && !saved && !skipped && (result !== 'review' || state.selected.has(row.number)) ? (
          <Field orientation="horizontal" className="min-w-0 flex-1 items-center gap-3 pl-1">
            <Checkbox
              id={id}
              checked={state.selected.has(row.number)}
              disabled={locked}
              onCheckedChange={(value) => visit.select([row], value)}
            />
            <FieldLabel className="min-h-11 min-w-0 flex-1 cursor-pointer py-2" htmlFor={id}>
              {choice}
            </FieldLabel>
          </Field>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-1">
            {saved && <Check aria-hidden className="size-4 shrink-0" />}
            {choice}
          </div>
        )}
        {row.preview && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            ref={preview}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={title}
            onClick={toggle}
          >
            <Eye aria-hidden />
          </Button>
        )}
      </div>
      {state.current === row.number && state.working !== 'checking' ? (
        <p className="pb-2 font-medium">{m.knowledge_private_saving()}</p>
      ) : (
        ((result && result !== 'review') || skipped) && (
          <p className="pb-2 pl-8 text-xs font-medium">
            {skipped
              ? m.notes_import_skipped()
              : saved
                ? m.notes_import_saved()
                : result === 'unavailable'
                  ? m.notes_import_unavailable()
                  : result === 'uncertain'
                    ? m.knowledge_private_uncertain()
                    : result === 'limit'
                      ? m.notes_import_limit()
                      : m.knowledge_memo_rejected()}
          </p>
        )
      )}
      <ResourceDetailsDialog
        label={title}
        locale={locale}
        triggerRef={preview}
        open={open}
        onOpenChange={(next) => {
          if (next !== open) toggle();
        }}
      >
        {open && row.preview && (
          <div className="min-w-0 space-y-3">
            {!saved && !prior && (
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                disabled={locked}
                onClick={() => visit.skip(row)}
              >
                {skipped ? m.notes_import_undo_skip() : m.notes_import_skip()}
              </Button>
            )}
            {(saved || prior) && canRead && (
              <div ref={comparison} className="flex scroll-mb-40 flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className={knowledgeControl}
                  disabled={locked}
                  onClick={() => void visit.check(row)}
                >
                  {state.current === row.number ? m.knowledge_navigation_preparing() : m.notes_import_verify()}
                </Button>
                <p role="status">
                  {verified &&
                    {
                      same: m.notes_import_verified(),
                      markers: m.notes_import_markers(),
                      changed: m.notes_import_saved_changed(),
                      unavailable: m.notes_import_compare_failed(),
                    }[verified]}
                </p>
              </div>
            )}
            {matches && candidate && (
              <div
                ref={comparison}
                className="flex scroll-mb-40 flex-wrap items-center justify-between gap-x-2 border-b border-border pb-2"
              >
                <div className="min-w-0 text-sm">
                  <p>
                    {m.notes_import_example({
                      position: matches.position,
                      total: matches.total,
                      date: memoDate(memoCapturedAt(candidate.memo), locale),
                    })}
                  </p>
                  <MemoLabels value={candidate.memo} />
                </div>
                {canRead && (
                  <Button
                    type="button"
                    className={knowledgeControl}
                    variant="outline"
                    disabled={locked}
                    onClick={() => void visit.check(row, different && matches.position < matches.total)}
                  >
                    {state.current === row.number && state.working === 'checking'
                      ? m.knowledge_navigation_preparing()
                      : different && matches.position < matches.total
                        ? m.notes_import_next_match()
                        : m.notes_import_check_text()}
                  </Button>
                )}
                <p role="status" className="w-full text-sm font-medium empty:hidden">
                  {verdict}
                  {matches.interrupted && <span className="block">{m.notes_import_compare_failed()}</span>}
                  {different && matches.position === matches.total && state.comparison?.next && (
                    <span className="block">{m.notes_import_older()}</span>
                  )}
                </p>
                {candidate.difference && (
                  <dl className="mt-2 grid w-full min-w-0 gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-muted-foreground">{m.notes_import_in_notes()}</dt>
                      <dd dir="auto" className="whitespace-pre-wrap">
                        {candidate.difference.saved}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <bdi>{row.name}</bdi>
                      </dt>
                      <dd dir="auto" className="whitespace-pre-wrap">
                        {candidate.difference.file}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            )}
            {result === 'review' && !skipped && (
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                disabled={locked}
                onClick={() => visit.select([row], !state.selected.has(row.number))}
              >
                {state.selected.has(row.number) ? m.notes_import_exclude() : m.notes_import_record_new()}
              </Button>
            )}
            {!saved && !prior && (row.recorded || (row.updated && row.updated !== row.created)) && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {[
                  row.recorded && m.notes_export_created({ date: memoDate(row.recorded, locale) }),
                  row.updated &&
                    row.updated !== row.created &&
                    m.notes_import_updated({ date: memoDate(row.updated, locale) }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {!saved && !prior && !skipped && row.organization && state.options.organization ? (
              <MemoOrganizationEditor
                value={edit?.draft ?? organize(row.organization)}
                changed={!!edit}
                disabled={locked}
                update={(draft) => visit.edit(row, draft, pendingTag(draft))}
              />
            ) : labels ? (
              <MemoLabels value={labels} />
            ) : null}
            {!saved && !prior && (row.omittedTags || row.invalidPin) && (
              <div className="space-y-1 text-xs text-muted-foreground">
                {row.omittedTags && (
                  <p>
                    {m.notes_import_tag_skips({ count: row.omittedTags.count })}
                    {row.omittedTags.examples.map((tag, index) => (
                      <bdi key={index}> · {tag}</bdi>
                    ))}
                  </p>
                )}
                {!state.options.organization && <p>{m.notes_import_repair()}</p>}
              </div>
            )}
            <div className="max-h-[40dvh] min-w-0 overflow-auto" tabIndex={0}>
              {copy.titles && (
                <p dir="auto" className="mb-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {row.browser?.title}
                </p>
              )}
              <DocumentBody
                document={row.preview.body}
                locale={locale}
                className="[&_ul[data-type=taskList]>li]:relative [&_ul[data-type=taskList]>li]:ps-6 [&_li>input]:absolute [&_li>input]:start-0 [&_li>input]:top-[0.4em] [&_li>input:not(:checked)]:border-foreground/60"
              />
              {copy.source && (
                <p className="mt-3">
                  <bdi>{sourceLine(row)}</bdi>
                </p>
              )}
            </div>
          </div>
        )}
      </ResourceDetailsDialog>
    </li>
  );
}
