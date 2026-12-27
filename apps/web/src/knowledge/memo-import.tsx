import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Check, ChevronDown, ChevronUp, FileUp, LockKeyhole, Pin } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { memoDate } from './memo-list';
import { MemoLabels, MemoOrganizationEditor, organize, pendingTag } from './memo-organization';
import { memoPortableLimit } from './memo-portable-format';
import type { MemoOperations } from './memo-workspace';
import { looseFileLimit, sourceLine, type ImportIssue, type ImportRow } from './memo-import-preview';
import { MemoImportVisit, type ImportOptions } from './memo-import-visit';
import { knowledgeControl } from './workspace';

type Props = {
  operations: MemoOperations;
  locale: string;
  onImported: () => void;
  onBusyChange: (busy: boolean) => void;
};

function issueText(issue: ImportIssue) {
  switch (issue) {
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

function ImportOption({
  visit,
  name,
  label,
  locked,
}: {
  visit: MemoImportVisit;
  name: keyof ImportOptions;
  label: string;
  locked: boolean;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="w-auto items-center gap-2 pl-1">
      <Checkbox
        id={id}
        checked={visit.snapshot().options[name]}
        disabled={locked}
        onCheckedChange={(value) => visit.option(name, value)}
      />
      <FieldLabel htmlFor={id} className="min-h-11 cursor-pointer font-normal">
        {label}
      </FieldLabel>
    </Field>
  );
}

function ReviewedRow({
  row,
  visit,
  locale,
  locked,
  open,
  toggle,
}: {
  row: ImportRow;
  visit: MemoImportVisit;
  locale: string;
  locked: boolean;
  open: boolean;
  toggle: () => void;
}) {
  const id = useId();
  const item = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    if (open) item.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  const state = visit.snapshot();
  const result = state.results.get(row.number);
  const saved = result === 'saved';
  const copy = visit.copy(row);
  const edit = state.edits.get(row.number);
  const labels = saved
    ? copy.organization
    : copy.organization === null
      ? edit?.draft
      : (copy.organization ?? row.organization);
  const date = saved ? copy.originalCapturedAt : row.created;
  const match = row.duplicate ?? row.repeatedBy;
  const warnings = [
    row.issue && issueText(row.issue),
    match && m.notes_import_duplicate({ number: match }),
    state.recent && state.recent !== 'failed' && state.recent.matches.has(row.number) && m.notes_import_possible(),
    row.archived && m.notes_import_archived(),
    row.reply && m.notes_import_comment(),
    row.attachment && m.notes_import_attachment(),
    row.literal && m.notes_import_literal(),
    !saved && row.invalidDate && m.notes_import_bad_date(),
    !saved && row.invalidPin && m.notes_import_bad_pin(),
    !saved && !open && row.omittedTags && m.notes_import_tag_skips({ count: row.omittedTags.count }),
    !open && copy.organization === null && m.notes_workspace_tag_error(),
  ].filter(Boolean);
  const Icon = open ? ChevronUp : ChevronDown;
  const choice = (
    <span className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
      {row.preview && (
        <bdi className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">
          {row.preview.excerpt || m.knowledge_memo_body()}
        </bdi>
      )}
      <span className="block text-xs font-normal text-muted-foreground">
        {row.number}. <bdi>{row.name}</bdi>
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
      {!open && labels && (labels.pinned || labels.tags.length > 0) && (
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
    <li ref={item} className="min-w-0 scroll-mb-28 py-1">
      <div className="flex min-w-0 items-center gap-1">
        {row.preview && !saved ? (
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
            aria-expanded={open}
            aria-label={m.notes_import_preview({ number: row.number })}
            onClick={toggle}
          >
            <Icon aria-hidden />
          </Button>
        )}
      </div>
      {state.current === row.number ? (
        <p className="pb-2 font-medium">{m.knowledge_private_saving()}</p>
      ) : (
        result && (
          <p className="pb-2 pl-8 text-xs font-medium">
            {saved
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
      {open && row.preview && (
        <div
          className="mb-2 min-w-0 space-y-3 rounded-lg bg-muted/50 p-3"
          onFocus={(event) => {
            // Removing a tag can move the newly enabled field underneath the sticky save bar.
            const field = event.target;
            if (field instanceof HTMLInputElement)
              requestAnimationFrame(() => {
                if (field === document.activeElement) field.scrollIntoView({ block: 'nearest' });
              });
          }}
        >
          {!saved && (row.recorded || (row.updated && row.updated !== row.created)) && (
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
          {!saved && row.organization && state.options.organization ? (
            <MemoOrganizationEditor
              value={edit?.draft ?? organize(row.organization)}
              changed={!!edit}
              disabled={locked}
              update={(draft) => visit.edit(row, draft, pendingTag(draft))}
            />
          ) : labels ? (
            <MemoLabels value={labels} />
          ) : null}
          {!saved && (row.omittedTags || row.invalidPin) && (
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
            <DocumentBody document={row.preview.body} locale={locale} />
            {copy.source && (
              <p className="mt-3">
                <bdi>{sourceLine(row)}</bdi>
              </p>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function MemoImport({ operations, locale, onImported, onBusyChange }: Props) {
  const [visit] = useState(() => new MemoImportVisit(operations));
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const [opened, setOpened] = useState<number>();
  const { review, working, recent } = state;
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const saved = state.saved.size;
  const pendingRow = [...state.results].find(([, result]) => result === 'uncertain')?.[0];
  const uncertain = pendingRow !== undefined;
  const saving = working === 'saving' || working === 'stopping';
  const locked = !!working || uncertain;
  const unsaved = review?.rows.filter((row) => row.preview && !state.saved.has(row.number)) ?? [];
  const remaining = unsaved.length > 0;
  const metadata = unsaved.some((row) => row.organization);
  const changed = state.selected.size > 0 || state.edits.size > 0;
  const protectedNow = locked || changed || (!saved && !!remaining);
  const clear = () => {
    visit.clear();
    setOpened(undefined);
  };
  const { requestDiscard } = useAuthoringDeparture(
    protectedNow,
    saving || uncertain,
    JSON.stringify([protectedNow, saving, uncertain]),
    clear,
    visit.clear,
    undefined,
    {
      title: m.notes_import_leave(),
      unsaved: m.notes_import_discard(),
      pending: m.notes_import_pending(),
      discardTitle: m.notes_import_leave(),
      discardPending: m.notes_import_pending(),
      discardUnsaved: m.notes_import_discard(),
      discardAction: m.notes_import_clear(),
    },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );
  useLayoutEffect(() => () => visit.clear(), [visit]);
  useLayoutEffect(() => {
    onBusyChange(protectedNow);
    return () => onBusyChange(false);
  }, [onBusyChange, protectedNow]);
  const wasReview = useRef(false);
  useLayoutEffect(() => {
    if (review) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest' });
    } else if (wasReview.current) pick.current?.focus();
    wasReview.current = !!review;
  }, [review, state.page]);

  if (!operations.current() || !operations.can('create')) return null;
  if (!review) {
    return (
      <div className="min-w-0 space-y-3">
        <p>{m.notes_import_local()}</p>
        <input
          type="file"
          ref={input}
          multiple
          hidden
          accept=".zip,.json,.md,.markdown,.txt"
          disabled={!!working}
          aria-label={m.notes_import_choose()}
          onChange={(event) => {
            if (event.currentTarget.files) void visit.choose(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />
        <Button
          type="button"
          ref={pick}
          className={knowledgeControl}
          disabled={!!working}
          onClick={() => input.current?.click()}
        >
          <FileUp aria-hidden />
          {m.notes_import_choose()}
        </Button>
        {working === 'reading' ? (
          <div className="flex flex-wrap items-center gap-2">
            <span role="status">{m.thread_portable_reading()}</span>
            <Button type="button" variant="outline" className={knowledgeControl} onClick={clear}>
              {m.thread_portable_cancel()}
            </Button>
          </div>
        ) : state.issue ? (
          <p role="alert">{issueText(state.issue)}</p>
        ) : null}
        <p className="text-xs leading-relaxed text-muted-foreground">
          {m.notes_import_formats({ count: looseFileLimit })}
        </p>
      </div>
    );
  }

  const rows = visit.visible();
  const selected = rows.filter((row) => state.selected.has(row.number));
  const invalid = selected.find((row) => visit.copy(row).organization === null);
  // Manually saving a later duplicate also removes its first occurrence from bulk selection.
  const savedGroups = new Set(
    review.rows.filter((row) => state.results.get(row.number) === 'saved').map((row) => row.duplicate ?? row.number),
  );
  const fresh = rows.filter(
    (row) =>
      row.preview &&
      !savedGroups.has(row.number) &&
      !row.duplicate &&
      !(recent && recent !== 'failed' && recent.matches.has(row.number)),
  );
  const pages = Math.ceil(review.rows.length / memoPortableLimit);
  return (
    <section className="min-w-0 space-y-1" aria-label={m.notes_import_choose()}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 ref={heading} tabIndex={-1} className="scroll-mt-4 text-base font-semibold outline-none" aria-live="polite">
          {m.notes_import_totals({ total: review.rows.length, saved })}
        </h3>
        <Button
          type="button"
          variant="ghost"
          className={knowledgeControl}
          disabled={!!working}
          onClick={() => (uncertain || changed ? requestDiscard(clear) : clear())}
        >
          {m.notes_import_clear()}
        </Button>
      </div>
      {review.incomplete && <p role="alert">{m.notes_import_incomplete()}</p>}
      {remaining && <p className="text-sm">{m.notes_import_private()}</p>}
      {metadata && <p className="text-xs leading-relaxed text-muted-foreground">{m.notes_import_metadata()}</p>}
      {remaining && (
        <div className="flex flex-wrap items-center gap-x-4">
          {metadata && (
            <ImportOption visit={visit} name="organization" label={m.notes_import_organization()} locked={locked} />
          )}
          {unsaved.some((row) => row.created) && (
            <ImportOption visit={visit} name="dates" label={m.notes_import_dates()} locked={locked} />
          )}
          <ImportOption visit={visit} name="source" label={m.notes_import_source()} locked={locked} />
          {operations.can('list') &&
            (recent && recent !== 'failed' ? (
              <p role="status" className="min-w-0 flex-1 basis-64 text-xs text-muted-foreground">
                {m.notes_import_compared({ count: recent.checked, matches: recent.matches.size })}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pb-2 sm:pb-0">
                <Button
                  type="button"
                  variant="outline"
                  className={knowledgeControl}
                  disabled={locked}
                  onClick={() => void visit.compare()}
                >
                  {working === 'comparing' ? m.knowledge_navigation_preparing() : m.notes_import_compare()}
                </Button>
                {recent === 'failed' && <span role="alert">{m.knowledge_private_unavailable()}</span>}
              </div>
            ))}
        </div>
      )}
      <ol className="min-w-0 divide-y divide-border border-t border-border [&_button]:scroll-mb-28 [&_input]:scroll-mb-28 [&_[tabindex]]:scroll-mb-28">
        {rows.map((row) => (
          <ReviewedRow
            key={row.number}
            row={row}
            visit={visit}
            locale={locale}
            locked={locked}
            open={opened === row.number}
            toggle={() => setOpened(opened === row.number ? undefined : row.number)}
          />
        ))}
      </ol>
      <CataloguePageNavigation
        page={state.page}
        pages={pages}
        disabled={locked}
        onPageChange={(page) => {
          setOpened(undefined);
          visit.page(page);
        }}
        labels={{
          navigation: m.notes_import_choose(),
          previous: m.prq_previous(),
          next: m.prq_next(),
          page: (page) => m.library_window_number({ page }),
        }}
      />
      {rows.some((row) => row.preview && state.results.get(row.number) !== 'saved') && (
        <footer className="sticky bottom-0 z-10 border-t border-border bg-background py-2 shadow-[0_24px_0_var(--background)]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            {!locked && (
              <Button
                type="button"
                variant="ghost"
                className={knowledgeControl}
                disabled={!fresh.length && !selected.length}
                onClick={() => (selected.length ? visit.select(rows, false) : visit.select(fresh, true))}
              >
                {selected.length ? m.notes_import_none() : m.notes_import_select()}
              </Button>
            )}
            {saving ? (
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl + ' ml-auto'}
                disabled={working === 'stopping'}
                onClick={() => visit.stop()}
              >
                {m.notes_import_stop()}
              </Button>
            ) : (
              <Button
                type="button"
                className={knowledgeControl + ' ml-auto'}
                disabled={!!working || !!invalid || (!uncertain && !selected.length)}
                onClick={() => void visit.save(onImported)}
              >
                <LockKeyhole aria-hidden />
                {uncertain ? m.knowledge_private_retry_exact() : m.notes_import_save({ count: selected.length })}
              </Button>
            )}
          </div>
          {invalid && <p role="alert">{m.notes_import_check_tags({ number: invalid.number })}</p>}
          {uncertain && <p role="alert">{m.notes_import_uncertain({ number: pendingRow })}</p>}
          {(state.stopped || working === 'stopping') && <p role="status">{m.notes_import_stopped()}</p>}
        </footer>
      )}
    </section>
  );
}
