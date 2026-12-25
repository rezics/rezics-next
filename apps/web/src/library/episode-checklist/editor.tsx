import { useId } from 'react';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { Link } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { Exposure } from '../../kernel/exposure';
import type { ChecklistRow, ChecklistVisit } from './contract';
import { checklistActionClass, checklistPrimaryActionClass } from './states';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';

function rowLabel(row: ChecklistRow, index: number): string {
  if (row.membership === 'unavailable' || row.episodeSubjectId === null) return m.library_progress_episodes_redacted();
  if (row.label) return row.label;
  if (row.ordinal) return row.ordinal;
  return m.library_progress_episodes_ordinal_unavailable({ index: index + 1 });
}

function selected(visit: ChecklistVisit, id: string, completed: boolean): boolean {
  if (completed) return !visit.selection.remove.includes(id);
  return visit.selection.add.includes(id);
}

type AdmittedEpisodeFact = Pick<ChecklistRow, 'label' | 'ordinal'>;

function admittedEpisodeName(
  visit: ChecklistVisit,
  episodeFacts: ReadonlyMap<string, AdmittedEpisodeFact>,
  id: string,
): string {
  const fact = episodeFacts.get(id) ?? visit.rows.find((row) => row.episodeSubjectId === id);
  return fact?.label || fact?.ordinal || m.library_progress_episodes_redacted();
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
  onUndo,
  onReview,
  onClear,
  onContinue,
}: {
  visit: ChecklistVisit;
  embedded?: boolean;
  busy: boolean;
  onToggle: (id: string, completed: boolean) => void;
  onUndo?: (() => void) | undefined;
  onReview: () => void;
  onClear: () => void;
  onContinue?: () => void;
}) {
  const headingId = useId();
  const dirty = visit.selection.add.length + visit.selection.remove.length > 0;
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
      {visit.rows.length ? (
        <ul role="list" className="divide-y divide-border">
          {visit.rows.map((row, index) => {
            const id = row.episodeSubjectId;
            const unavailable =
              row.membership === 'unavailable' ||
              id === null ||
              row.completed === null ||
              (!row.completed && row.membership !== 'member');
            const checked = id !== null && row.completed !== null ? selected(visit, id, row.completed) : false;
            return (
              <li key={id ?? `redacted:${index}`} className="min-w-0">
                {unavailable || !id || row.completed === null ? (
                  <p className="py-3 text-sm [overflow-wrap:anywhere]">
                    {rowLabel(row, index)}
                    {row.membership === 'detached' ? ` · ${m.library_progress_episodes_detached()}` : ''}
                    {row.membership === 'unavailable' ? ` · ${m.library_progress_episodes_redacted()}` : ''}
                    {row.completed === false ? ` · ${m.library_progress_episodes_unmarked()}` : ''}
                  </p>
                ) : (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm [overflow-wrap:anywhere]">
                    <NativeCheckbox
                      className="shrink-0"
                      checked={checked}
                      disabled={busy}
                      onChange={() => onToggle(id, row.completed === true)}
                    />
                    {row.label && row.ordinal ? (
                      <span className="min-w-5 tabular-nums text-muted-foreground">{row.ordinal}</span>
                    ) : null}
                    <span>
                      {rowLabel(row, index)}
                      {row.membership === 'detached' ? ` · ${m.library_progress_episodes_detached()}` : ''}
                      {row.ordinal === null && row.membership === 'member'
                        ? ` · ${m.library_progress_episodes_ordinal_unavailable({ index: index + 1 })}`
                        : ''}
                    </span>
                  </label>
                )}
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
        {!embedded || visit.rows.length || dirty ? (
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
            {m.library_progress_episode_page_undo()}
          </Button>
        ) : null}
        {!embedded || (marked && !dirty) ? (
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
  episodeFacts: ReadonlyMap<string, AdmittedEpisodeFact>;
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
              {m.library_progress_episodes_mark()}: {admittedEpisodeName(visit, episodeFacts, id)}
            </li>
          ))}
          {visit.selection.remove.map((id) => (
            <li key={`remove:${id}`} className="h-auto break-words">
              {m.library_progress_episodes_unmark()}: {admittedEpisodeName(visit, episodeFacts, id)}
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
                {admittedEpisodeName(visit, episodeFacts, id)} <code className="break-all text-xs">{id}</code>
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
