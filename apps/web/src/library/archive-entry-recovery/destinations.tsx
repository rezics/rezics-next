import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../../search/visited-pages';
import { useEffect, useId, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ChoiceField } from '@rezics/ui/choice-field';
import { m } from '../../paraglide/messages.js';
import { lookupSubjectPreviews } from '../../subject/preview-lookup';
import { readEntryStateChoices } from '../shelf/entries-actions';
import { readImportOccurrences } from '../personal-list-import/server';
import { occurrenceChoices } from '../occurrence-choices';
import { progressStateLabel, progressModeLabel } from '../archive-progress-recovery/review';

/** Remounted on a change of destination, including cancellation of its in-flight reads. */
export function EntryStateChoice({
  targetId,
  disabled,
  onEdit,
}: {
  targetId: string;
  disabled: boolean;
  onEdit: () => void;
}) {
  const id = useId();
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof readEntryStateChoices>>>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!targetId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setChoices(undefined);
    void lookupSubjectPreviews([targetId], signal)
      .then(async (items) => {
        const type = items.get(targetId)?.types[0];
        if (!signal.aborted && type) return readEntryStateChoices({ data: type, signal });
        return [];
      })
      .then((items) => {
        if (!signal.aborted) setChoices(items);
      })
      .catch(() => {
        if (!signal.aborted) setChoices([]);
      });
    return () => controller.abort();
  }, [targetId, attempt]);
  return (
    <>
      <label htmlFor={id}>{m.library_entry_history_current_state()}</label>
      <ChoiceField
        id={id}
        name="stateId"
        required
        disabled={disabled}
        defaultValue=""
        onValueChange={onEdit}
        items={[
          { value: '', label: m.library_selection_choose() },
          ...(choices ?? []).map(({ id, label }) => ({ value: id, label: label.text, lang: label.lang })),
        ]}
      />
      {targetId && !choices && <p role="status">{m.library_copy_lookup_loading()}</p>}
      {choices && !choices.length && (
        <>
          <p role="status">{m.library_vndb_states_unavailable()}</p>
          <Button type="button" variant="outline" onClick={() => retry((n) => n + 1)}>
            {m.subject_view_retry()}
          </Button>
        </>
      )}
    </>
  );
}

export function JournalSessionChoice({
  targetId,
  viewer,
  disabled,
}: {
  targetId: string;
  viewer: string;
  disabled: boolean;
}) {
  const id = useId();
  const [page, setPage] = useState<Awaited<ReturnType<typeof readImportOccurrences>>>();
  const [requested, request] = useState(() => firstCursorPage());
  const [admitted, admit] = useState(requested);
  const [attempt, retry] = useState(0);
  const cursor = requested.at(-1)?.cursor;
  useEffect(() => {
    if (!targetId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setPage(undefined);
    void readImportOccurrences({ data: { targetId, sender: viewer, ...(cursor ? { cursor } : {}) }, signal })
      .then((result) => {
        if (signal.aborted) return;
        if (result.kind === 'occurrences') admit(requested);
        setPage(result);
      })
      .catch(() => {
        if (!signal.aborted) setPage({ kind: 'unavailable' });
      });
    return () => controller.abort();
  }, [targetId, viewer, cursor, requested, attempt]);
  const choices = occurrenceChoices(
    page?.kind === 'occurrences'
      ? page.sessions.filter(
          (session) => session.state === 'active' || session.state === 'completed' || session.state === 'abandoned',
        )
      : [],
    (session) => progressStateLabel(session.state) + ' · ' + progressModeLabel(session.mode),
  );
  return (
    <>
      <label htmlFor={id}>{m.library_vndb_progress_occurrence()}</label>
      <ChoiceField
        id={id}
        key={cursor ?? 'first'}
        name="sessionId"
        required
        disabled={disabled}
        defaultValue=""
        items={[{ value: '', label: m.library_vndb_progress_choose() }, ...choices]}
      />
      {targetId && !page && <p role="status">{m.library_copy_lookup_loading()}</p>}
      {page?.kind === 'unavailable' && (
        <>
          <p role="status">{m.library_vndb_progress_read_unavailable()}</p>
          <Button type="button" variant="outline" onClick={() => retry((n) => n + 1)}>
            {m.subject_view_retry()}
          </Button>
        </>
      )}
      {page?.kind === 'occurrences' && !choices.length && (
        <p role="status">{m.library_progress_discovery_empty_filtered()}</p>
      )}
      <VisitedPageNavigation
        section={m.library_vndb_progress_occurrence()}
        {...cursorPageNavigation(admitted, page?.kind === 'occurrences' ? page.next : undefined, request)}
        busy={disabled || !page}
      />
    </>
  );
}
