import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { FileUp, LockKeyhole } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { currentClock } from './memo-import-clock';
import { ImportDates } from './memo-import-dates';
import { ImportProgress } from './memo-import-progress';
import { issueText, ReviewedRow } from './memo-import-row';
import { memoArchiveEntries } from '../studio/hosted-import-archive';
import { flomoLimit } from './memo-flomo';
import { MemoFileLinks } from './memo-file-links';
import { memoDate } from './memo-list';
import { memoPortableLimit } from './memo-portable-format';
import type { MemoOperations } from './memo-workspace';
import { looseFileLimit } from './memo-import-preview';
import { MemoImportVisit, type ImportOptions, type ImportScope } from './memo-import-visit';
import { knowledgeControl } from './workspace';

type Props = {
  back: ReactNode;
  operations: MemoOperations;
  locale: string;
  onImported: () => void;
  onBusyChange: (busy: boolean) => void;
};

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

export function MemoImport({ back, operations, locale, onImported, onBusyChange }: Props) {
  const [visit] = useState(() => new MemoImportVisit(operations));
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const [revealed, setRevealed] = useState(false);
  const [opened, setOpened] = useState<number>();
  const { review, working, comparison, group } = state;
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [dateEditorOpen, setDateEditorOpen] = useState(false);
  const dateButton = useRef<HTMLButtonElement>(null);
  const saved = state.saved.size;
  const pendingRow = [...state.results].find(([, result]) => result === 'uncertain')?.[0];
  const uncertain = pendingRow !== undefined;
  useLayoutEffect(() => {
    if (pendingRow !== undefined) setOpened(pendingRow);
  }, [pendingRow]);
  const saving = working === 'saving' || working === 'stopping';
  const locked = !!working || uncertain;
  const unsaved = visit.rows('remaining').filter((row) => row.preview);
  const remaining = unsaved.length > 0;
  const showOptions =
    remaining &&
    state.scope !== 'saved' &&
    state.scope !== 'recorded' &&
    state.scope !== 'skipped' &&
    (state.scope !== 'issues' || visit.rows('issues').some((row) => row.preview));
  const metadata = showOptions && unsaved.some((row) => row.organization);
  const changed =
    state.selected.size > 0 ||
    state.edits.size > 0 ||
    Array.from(state.clocks.keys()).some((number) => !state.saved.has(number));
  const protectedNow = locked || changed || remaining;
  const clear = () => {
    visit.clear();
    setDateEditorOpen(false);
    setRevealed(false);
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
  }, [onBusyChange, protectedNow, working]);
  const wasReview = useRef(false);
  useLayoutEffect(() => {
    if (review) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest' });
    } else if (wasReview.current) pick.current?.focus();
    wasReview.current = !!review;
  }, [review, state.page, state.scope, group, state.restored]);

  if (!operations.current() || !operations.can('create')) return null;
  if (!review) {
    return (
      <div className="min-w-0 space-y-3">
        {back}
        <p>{m.notes_import_local()}</p>
        <input
          type="file"
          ref={input}
          multiple
          hidden
          accept=".zip,.json,.md,.markdown,.txt,.html"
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
            <Button type="button" variant="outline" className={knowledgeControl} onClick={clear}>
              {m.thread_portable_cancel()}
            </Button>
            <span role="status" className="tabular-nums">
              {state.progress ? m.notes_import_reading(state.progress) : m.thread_portable_reading()}
            </span>
          </div>
        ) : state.issue ? (
          <p role="alert">
            {state.issue === 'limit' ? m.notes_import_too_large({ count: memoArchiveEntries }) : issueText(state.issue)}
          </p>
        ) : null}
        <p className="text-xs leading-relaxed text-muted-foreground">
          {m.notes_import_formats({ count: looseFileLimit })}
          <span className="mt-1 block">{m.notes_import_browser_file()}</span>
          <span className="mt-1 block">{m.notes_import_flomo_file({ count: flomoLimit })}</span>
        </p>
      </div>
    );
  }

  if (dateEditorOpen)
    return (
      <ImportDates
        visit={visit}
        locale={locale}
        close={() => {
          setDateEditorOpen(false);
          requestAnimationFrame(() => dateButton.current?.focus());
        }}
      />
    );
  const rows = visit.visible();
  const clocks = visit.clockRows();
  const links = rows[0]?.links;
  const skipped = state.skipped.size;
  const unresolved = review.rows.length - saved - skipped - state.recorded.size;
  const next =
    review.rows.length > memoPortableLimit && (state.scope === 'all' || state.scope === 'remaining')
      ? visit.nextGroup()
      : [];
  const selected = (group ?? rows).filter((row) => state.selected.has(row.number));
  const stale =
    !uncertain &&
    selected.some(({ number }) => {
      const clock = state.clocks.get(number);
      return clock && !currentClock(clock);
    });
  const invalid = selected.find((row) => visit.copy(row).organization === null);
  // Manually saving a later duplicate also removes its first occurrence from bulk selection.
  const savedGroups = new Set(
    review.rows
      .filter((row) => state.saved.has(row.number) || state.recorded.has(row.number))
      .map((row) => row.duplicate ?? row.number),
  );
  const fresh = rows.filter(
    (row) =>
      row.preview &&
      !state.skipped.has(row.number) &&
      !state.recorded.has(row.number) &&
      state.results.get(row.number) !== 'review' &&
      (!state.restored || (comparison && !comparison.next && !state.compareFailed)) &&
      !savedGroups.has(row.number) &&
      !row.duplicate &&
      !comparison?.matches.has(row.number),
  );
  const pages = Math.ceil((group ?? visit.rows()).length / memoPortableLimit);
  const issues = visit.rows('issues').length;
  const overlap = visit.rows('overlap').length;
  const selectedGroups = new Set(selected.filter((row) => row.duplicate).map((row) => row.duplicate));
  const matched = selected.filter(
    (row) =>
      state.results.get(row.number) === 'review' ||
      comparison?.matches.has(row.number) ||
      row.duplicate ||
      selectedGroups.has(row.number) ||
      savedGroups.has(row.number),
  );
  const scopes = [
    { value: 'all', label: m.notes_import_all({ count: review.rows.length }) },
    { value: 'overlap', label: m.notes_import_repeats({ count: overlap }), disabled: !overlap },
    { value: 'issues', label: m.notes_import_issues({ count: issues }), disabled: !issues },
    { value: 'remaining', label: m.notes_import_remaining({ count: unresolved }), disabled: !unresolved },
    { value: 'skipped', label: m.notes_import_skipped() + ' (' + skipped + ')', disabled: !skipped },
    ...(state.restored
      ? [
          {
            value: 'recorded' as const,
            label: m.notes_import_recorded({ count: state.recorded.size }),
            disabled: !state.recorded.size,
          },
        ]
      : []),
    { value: 'saved', label: m.notes_import_saved() + ' (' + saved + ')', disabled: !saved },
  ] as const;
  return (
    <section className="min-w-0 space-y-1" aria-label={m.notes_import_choose()}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 ref={heading} tabIndex={-1} className="scroll-mt-4 text-base font-semibold outline-none" aria-live="polite">
          {m.notes_import_totals({ total: review.rows.length, saved })}
          {(skipped > 0 || saved > 0 || state.restored) && (
            <span className="block text-sm font-normal text-muted-foreground">
              {m.notes_import_balance({ skipped, unresolved })}
              {state.restored && <> · {m.notes_import_recorded({ count: state.recorded.size })}</>}
            </span>
          )}
        </h3>
        <Button
          type="button"
          variant="ghost"
          className={knowledgeControl}
          disabled={!!working}
          onClick={() => (uncertain || changed || ((skipped || saved) && remaining) ? requestDiscard(clear) : clear())}
        >
          {m.notes_import_clear()}
        </Button>
      </div>
      {state.sourceFile && (
        <ImportProgress
          key={state.restored ? 'resumed' : 'fresh'}
          visit={visit}
          file={state.sourceFile}
          operations={operations}
        />
      )}
      {state.restored && (
        <p role="status" className="text-xs leading-relaxed">
          {m.notes_import_record_review()}
        </p>
      )}
      {review.archive && (
        <p className="text-xs text-muted-foreground">
          Memos · <bdi>{review.archive.username}</bdi> ·{' '}
          {m.notes_import_exported({ date: memoDate(review.archive.exported, locale) })}
        </p>
      )}
      {review.incomplete && <p role="alert">{m.notes_import_incomplete()}</p>}
      {showOptions && <p className="text-sm">{m.notes_import_private()}</p>}
      {links &&
        (links.concealed && !revealed ? (
          <Button type="button" variant="outline" className={knowledgeControl} onClick={() => setRevealed(true)}>
            {m.notes_visitor_reveal_links()}
          </Button>
        ) : (
          <MemoFileLinks
            destinations={links.destinations}
            checked={state.options.links}
            disabled={locked || !remaining}
            change={(value) => visit.option('links', value)}
          />
        ))}
      {showOptions && review.browser && (
        <p className="text-xs leading-relaxed text-muted-foreground">{m.notes_import_browser_date()}</p>
      )}
      {metadata && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {review.flomo ? m.notes_import_flomo_review() : m.notes_import_metadata()}
        </p>
      )}
      {showOptions && (
        <div className="flex flex-wrap items-center gap-x-4">
          {metadata && (
            <ImportOption visit={visit} name="organization" label={m.notes_import_organization()} locked={locked} />
          )}
          {unsaved.some((row) => row.created) && (
            <ImportOption visit={visit} name="dates" label={m.notes_import_dates()} locked={locked} />
          )}
          {review.browser ? (
            unsaved.some((row) => row.browser?.title) && (
              <ImportOption visit={visit} name="titles" label={m.notes_import_titles()} locked={locked} />
            )
          ) : (
            <ImportOption visit={visit} name="source" label={m.notes_import_source()} locked={locked} />
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1">
        {group ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              className={knowledgeControl}
              onClick={() => {
                setOpened(undefined);
                visit.leaveGroup();
              }}
            >
              {m.notes_import_cancel_group()}
            </Button>
            <p role="status" className="min-w-0 flex-1 text-sm">
              {m.notes_import_group_hint({ count: group.length })}
            </p>
          </>
        ) : (
          <ChoiceField<ImportScope>
            aria-label={m.search_filters()}
            wrap
            className="w-auto max-w-full"
            items={scopes}
            disabled={locked}
            value={state.scope}
            onValueChange={(scope) => {
              setOpened(undefined);
              visit.scope(scope);
            }}
          />
        )}
        {!group && showOptions && operations.can('list') && (
          <>
            {(!comparison || comparison.next) && (
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                disabled={locked}
                onClick={() => void visit.compare()}
              >
                {working === 'comparing'
                  ? m.knowledge_navigation_preparing()
                  : comparison
                    ? m.notes_import_more()
                    : m.notes_import_compare()}
              </Button>
            )}
            {comparison && (
              <Button
                type="button"
                variant="ghost"
                className={knowledgeControl}
                disabled={locked}
                onClick={() => void visit.compare(true)}
              >
                {m.notes_import_restart()}
              </Button>
            )}
            {next.length > 0 && (
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                className={knowledgeControl}
                onClick={() => {
                  setOpened(undefined);
                  visit.stage();
                }}
              >
                {m.notes_import_stage({ count: next.length })}
              </Button>
            )}
            {!comparison && !review.incomplete && unsaved.length > memoPortableLimit && (
              <p className="basis-full text-xs leading-relaxed text-muted-foreground">
                {m.notes_import_group_compare()}
              </p>
            )}
            {state.compareFailed && <p role="alert">{m.notes_import_compare_failed()}</p>}
            {comparison && (
              <p role="status" className="min-w-0 basis-full text-xs leading-relaxed text-muted-foreground">
                {m.notes_import_compared({ count: comparison.checked, matches: comparison.matches.size })}{' '}
                {comparison.next ? m.notes_import_older() : m.notes_import_end()}
              </p>
            )}
          </>
        )}
      </div>
      <ol className="min-w-0 divide-y divide-border border-t border-border [&_button]:scroll-mb-40 [&_input]:scroll-mb-40 [&_[tabindex]]:scroll-mb-40">
        {rows.map((row) => (
          <ReviewedRow
            key={row.number}
            row={row}
            visit={visit}
            locale={locale}
            locked={locked}
            canRead={operations.can('read')}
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
      {(group ||
        rows.some(
          (row) =>
            row.preview &&
            !state.skipped.has(row.number) &&
            !state.saved.has(row.number) &&
            !state.recorded.has(row.number),
        )) && (
        <footer className="sticky bottom-0 z-10 border-t border-border bg-popover py-2 shadow-[0_24px_0_var(--popover)]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            {!locked && !group && (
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
            {!locked && clocks.length > 0 && (
              <Button
                ref={dateButton}
                type="button"
                className={knowledgeControl}
                variant="outline"
                onClick={() => setDateEditorOpen(true)}
              >
                {m.notes_import_clock_dates({ count: clocks.length })}
              </Button>
            )}
            {group && saving && state.current && (
              <span role="status">{m.notes_import_saving_item({ number: state.current })}</span>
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
                disabled={!!working || stale || !!invalid || (!uncertain && !selected.length)}
                onClick={() => void visit.save(onImported)}
              >
                <LockKeyhole aria-hidden />
                {uncertain
                  ? m.knowledge_private_retry_exact()
                  : group
                    ? m.notes_import_save_group({ count: selected.length })
                    : m.notes_import_save({ count: selected.length })}
              </Button>
            )}
          </div>
          {!locked && matched.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <span role="status" className="text-xs">
                {m.notes_import_selected_matches({ count: matched.length })}
              </span>
              <Button
                type="button"
                variant="link"
                className={knowledgeControl}
                onClick={() => visit.select(matched, false)}
              >
                {m.notes_import_exclude()}
              </Button>
            </div>
          )}
          {stale && <p role="alert">{m.notes_import_clock_changed()}</p>}
          {invalid && <p role="alert">{m.notes_import_check_tags({ number: invalid.number })}</p>}
          {(saved > 0 || uncertain || state.stopped || state.selected.size > selected.length) && (
            <p role="status" className="text-xs leading-relaxed tabular-nums">
              {m.notes_import_report({ saved, selected: state.selected.size, issues })}
            </p>
          )}
          {uncertain && <p role="alert">{m.notes_import_uncertain({ number: pendingRow })}</p>}
          {(state.stopped || working === 'stopping') && <p role="status">{m.notes_import_stopped()}</p>}
        </footer>
      )}
    </section>
  );
}
