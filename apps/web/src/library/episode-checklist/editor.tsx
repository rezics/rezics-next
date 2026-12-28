import { CompareEpisodes, EpisodeFiles, FileEvidence, type FileReview } from './file-review';
import type { FileMark } from './episode-file';
import { useId, useLayoutEffect, useRef } from 'react';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { Link } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { Exposure } from '../../kernel/exposure';
import { EpisodeLink, type EpisodeName, EpisodeReturn, EpisodeTitle, episodeNames } from './episode-return';
import { getLocale } from '../../paraglide/runtime.js';
import { foreignLanguageName } from '../../subject/language';
import { EPISODE_MUTATION_CAP, type ChecklistVisit } from './contract';
import { pageSelection } from './controller';
import { checklistActionClass, checklistPrimaryActionClass } from './states';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';

function selected(visit: ChecklistVisit, id: string, completed: boolean): boolean {
  if (completed) return !visit.selection.remove.includes(id);
  return visit.selection.add.includes(id);
}

export function EpisodeChecklistReadout({ visit, embedded = false }: { visit: ChecklistVisit; embedded?: boolean }) {
  return (
    <section className="space-y-3" aria-label={m.library_progress_episodes_heading()}>
      {!embedded ? <h3 className="text-lg font-semibold">{m.library_progress_episodes_heading()}</h3> : null}
      <p className="text-sm text-muted-foreground">{m.library_progress_episodes_intro()}</p>
      {!embedded && visit.binding ? (
        <p className="text-sm">{m.library_progress_measures_shared_revision({ revision: visit.binding.revision })}</p>
      ) : null}
      {visit.completeness === 'unavailable' ? (
        embedded ? null : (
          <p className="text-sm text-muted-foreground">{m.library_progress_episodes_completeness_unavailable()}</p>
        )
      ) : (
        <p className="text-sm">{m.library_progress_episodes_completed({ count: visit.completeness })}</p>
      )}
      {visit.membership === 'unavailable' && visit.kind === 'ready' ? (
        <p role="status">{m.library_progress_episodes_membership_unavailable()}</p>
      ) : null}
      {!embedded ? (
        <Link
          to="/library/progress"
          search={visit.binding ? { subjectId: visit.binding.subjectId } : {}}
          preload={false}
          className={checklistActionClass}
        >
          {m.library_progress_episodes_return_library()}
        </Link>
      ) : null}
    </section>
  );
}

export function EpisodeChecklistEditor({
  visit,
  embedded = false,
  busy,
  onToggle,
  onSelectPage,
  onUndo,
  onReview,
  onClear,
  onContinue,
  transfer,
  find,
  expired,
}: {
  visit: ChecklistVisit;
  embedded?: boolean;
  busy: boolean;
  transfer?: FileReview;
  onToggle: (id: string, completed: boolean, source?: FileMark) => void;
  onSelectPage?: (selection: ChecklistVisit['selection']) => void;
  onUndo?: (() => void) | undefined;
  onReview: () => void;
  onClear: () => void;
  onContinue?: () => void;
  find?: () => void;
  expired?: boolean;
}) {
  const headingId = useId();
  const list = useRef<HTMLUListElement>(null);
  const names = episodeNames(visit.rows);
  const catalogue = !!visit.catalogue && !expired && !busy && visit.inspectRevision === visit.binding?.revision;
  const dirty = visit.selection.add.length + visit.selection.remove.length > 0;
  const page = catalogue && onSelectPage && !transfer?.file ? pageSelection(visit) : null;
  const pageButton = useRef<HTMLButtonElement>(null);
  const undoCount = visit.selection.pageAdds?.length ?? 0;
  useLayoutEffect(() => {
    // The return link and file controls above collapse when a draft starts.
    if (pageButton.current === document.activeElement) pageButton.current?.scrollIntoView({ block: 'nearest' });
  }, [undoCount]);
  const marked =
    visit.rows.some((row) => row.completed !== false) ||
    (typeof visit.completeness === 'number' && visit.completeness > 0);
  return (
    <section className="space-y-4" aria-labelledby={embedded ? undefined : headingId}>
      {!embedded ? (
        <h3 id={headingId} className="text-lg font-semibold">
          {m.library_progress_episodes_heading()}
        </h3>
      ) : null}
      {catalogue && !transfer?.file && !dirty && visit.rows.length > 0 && (
        <EpisodeReturn
          visit={visit}
          names={names}
          {...(find ? { find } : {})}
          reveal={(index) => {
            const input = list.current?.children[index]?.querySelector('input');
            input?.focus({ preventScroll: true });
            input?.scrollIntoView({ block: 'center' });
          }}
        />
      )}
      {transfer && catalogue && visit.binding && !dirty && !transfer.file && (
        <EpisodeFiles
          rows={visit.rows}
          parent={visit.binding.subjectId}
          change={transfer.change}
          prepare={transfer.prepare}
        />
      )}
      {page === 'limit' ? (
        <p className="text-sm">{m.library_progress_episode_page_limit({ count: EPISODE_MUTATION_CAP })}</p>
      ) : page && onSelectPage ? (
        <Exposure operation="progress_session.record">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              ref={pageButton}
              type="button"
              variant="outline"
              className="ui-control scroll-mt-24"
              onClick={() => onSelectPage(page)}
            >
              {undoCount
                ? m.library_progress_episode_page_revert({ count: undoCount })
                : m.library_progress_episode_page_select({ count: page.pageAdds?.length ?? 0 })}
            </Button>
            <span className="text-sm text-muted-foreground" role="status">
              {dirty &&
                m.library_progress_episode_page_totals({
                  add: visit.selection.add.length,
                  remove: visit.selection.remove.length,
                })}
            </span>
          </div>
        </Exposure>
      ) : null}
      {transfer?.file ? (
        <CompareEpisodes
          {...transfer}
          file={transfer.file}
          names={names}
          rows={visit.rows}
          busy={!catalogue}
          onToggle={onToggle}
        />
      ) : visit.rows.length ? (
        <ul ref={list} role="list" className="divide-y divide-border">
          {visit.rows.map((row, index) => {
            const id = row.episodeSubjectId;
            const name = id ? names.get(id) : undefined;
            const language = row.label && foreignLanguageName(row.language, getLocale());
            const unavailable =
              row.membership === 'unavailable' ||
              id === null ||
              row.completed === null ||
              (!row.completed && row.membership !== 'member');
            const checked = id !== null && row.completed !== null ? selected(visit, id, row.completed) : false;
            return (
              <li key={id ?? `redacted:${index}`} className="flex min-w-0 items-center gap-2">
                {unavailable || !id || row.completed === null ? (
                  <p className="py-3 text-sm [overflow-wrap:anywhere]">
                    <EpisodeTitle name={name} />
                    {row.membership === 'detached' ? ` · ${m.library_progress_episodes_detached()}` : ''}
                    {row.completed === false ? ` · ${m.library_progress_episodes_unmarked()}` : ''}
                  </p>
                ) : (
                  <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 text-sm [overflow-wrap:anywhere]">
                    <NativeCheckbox
                      className="shrink-0"
                      checked={checked}
                      disabled={busy}
                      onChange={() => onToggle(id, row.completed === true)}
                    />
                    {row.label && row.ordinal ? (
                      <span className="min-w-5 max-w-1/3 tabular-nums text-muted-foreground">{row.ordinal}</span>
                    ) : null}
                    <span>
                      <bdi lang={row.language}>{row.label || row.ordinal || m.screen_episode_reader_episode()}</bdi>
                      {language && <span className="text-muted-foreground"> · {language}</span>}
                      {name?.reference && (
                        <>
                          {' '}
                          ·{' '}
                          <bdi className="inline-block max-w-full wrap-anywhere text-muted-foreground">
                            {name.reference}
                          </bdi>
                        </>
                      )}
                      {row.membership === 'detached' ? ` · ${m.library_progress_episodes_detached()}` : ''}
                    </span>
                  </label>
                )}
                {catalogue && name && <EpisodeLink row={row} name={name} />}
              </li>
            );
          })}
        </ul>
      ) : visit.membership !== 'unavailable' ? (
        <p>{m.library_progress_episodes_empty()}</p>
      ) : null}
      <div
        className={
          dirty && onUndo
            ? 'sticky bottom-[var(--bottom-nav-height,0px)] z-10 flex flex-wrap items-center gap-2 border-t bg-background py-2'
            : 'flex flex-wrap gap-3'
        }
      >
        {!embedded || (!transfer?.file && visit.rows.length) || dirty ? (
          <Exposure operation="progress_session.record">
            <Button
              type="button"
              variant="default"
              className={checklistPrimaryActionClass}
              disabled={busy || !dirty}
              data-checklist-apply
              onClick={onReview}
            >
              {m.library_progress_episodes_apply()}
            </Button>
          </Exposure>
        ) : null}
        {dirty && onUndo ? (
          <Button type="button" className="ui-control" variant="outline" disabled={busy} onClick={onUndo}>
            {undoCount ? m.library_progress_episode_page_undo_all() : m.library_progress_episode_page_undo()}
          </Button>
        ) : null}
        {!embedded || (!transfer?.file && marked && !dirty) ? (
          <Exposure operation="progress_session.record">
            <Button
              type="button"
              variant="outline"
              data-checklist-clear
              className={checklistActionClass}
              disabled={busy}
              onClick={onClear}
            >
              {m.library_progress_episodes_clear()}
            </Button>
          </Exposure>
        ) : null}
        {visit.retainedNext && onContinue ? (
          <Button type="button" variant="outline" className={checklistActionClass} disabled={busy} onClick={onContinue}>
            {m.library_progress_episodes_continue()}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

export function EpisodeChecklistReview({
  visit,
  episodeFacts,
  busy,
  clear,
  onConfirm,
  onCancel,
}: {
  visit: ChecklistVisit;
  episodeFacts: ReadonlyMap<string, EpisodeName>;
  busy: boolean;
  clear: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <section className="space-y-4" aria-label={m.library_progress_episodes_review()}>
      <h3 data-checklist-review tabIndex={-1} className="scroll-mt-20 text-lg font-semibold">
        {m.library_progress_episodes_review()}
      </h3>
      {clear ? (
        <p>{m.library_progress_episodes_confirm_clear()}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {visit.selection.add.map((id) => (
            <li key={`add:${id}`} className="h-auto break-words">
              {m.library_progress_episodes_mark()}: <EpisodeTitle name={episodeFacts.get(id)} />
              <FileEvidence mark={episodeFacts.get(id)?.source} />
            </li>
          ))}
          {visit.selection.remove.map((id) => (
            <li key={`remove:${id}`} className="h-auto break-words">
              {m.library_progress_episodes_unmark()}: <EpisodeTitle name={episodeFacts.get(id)} />
              <FileEvidence mark={episodeFacts.get(id)?.source} />
            </li>
          ))}
        </ul>
      )}
      <details>
        <LibraryDisclosureSummary className="text-sm">{m.library_progress_details()}</LibraryDisclosureSummary>
        {visit.binding ? (
          <p className="text-sm">{m.library_progress_measures_shared_revision({ revision: visit.binding.revision })}</p>
        ) : null}
        {!clear
          ? [...visit.selection.add, ...visit.selection.remove].map((id) => (
              <p className="text-sm" key={id}>
                <EpisodeTitle name={episodeFacts.get(id)} /> <code className="break-all text-xs">{id}</code>
              </p>
            ))
          : null}
      </details>
      {visit.pending ? <p role="status">{m.library_progress_episodes_pending()}</p> : null}
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="default"
          className={checklistPrimaryActionClass}
          disabled={busy}
          onClick={onConfirm}
        >
          {m.library_progress_confirm_correction()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={checklistActionClass}
          disabled={busy || !!visit.retry}
          onClick={onCancel}
        >
          {m.library_progress_cancel()}
        </Button>
      </div>
    </section>
  );
}
