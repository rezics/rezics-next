import { useEffect, useId, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../../paraglide/messages.js';
import { lookupSubjectPreviews } from '../../subject/preview-lookup';
import { readEntryStateChoices } from '../entries-actions';
import { readImportOccurrences } from '../personal-list-import/server';
import { occurrenceChoices } from '../occurrence-choices';
import { progressStateLabel, progressModeLabel } from '../archive-progress-recovery/review';

/** Remounted on a change of destination, including cancellation of its in-flight reads. */
export function EntryStateChoice({ targetId, onEdit }: { targetId: string; onEdit: () => void }) {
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
      <NativeSelect id={id} className="w-full" name="stateId" required defaultValue="" onChange={onEdit}>
        <NativeSelectOption value="">{m.library_selection_choose()}</NativeSelectOption>
        {choices?.map(({ id, label }) => (
          <NativeSelectOption key={id} value={id} lang={label.lang}>
            {label.text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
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

export function JournalSessionChoice({ targetId, viewer }: { targetId: string; viewer: string }) {
  const id = useId();
  const [page, setPage] = useState<Awaited<ReturnType<typeof readImportOccurrences>>>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [attempt, retry] = useState(0);
  const cursor = cursors.at(-1);
  useEffect(() => {
    if (!targetId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setPage(undefined);
    void readImportOccurrences({ data: { targetId, sender: viewer, ...(cursor ? { cursor } : {}) }, signal })
      .then((result) => {
        if (!signal.aborted) setPage(result);
      })
      .catch(() => {
        if (!signal.aborted) setPage({ kind: 'unavailable' });
      });
    return () => controller.abort();
  }, [targetId, viewer, cursor, attempt]);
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
      <NativeSelect id={id} key={cursor ?? 'first'} className="w-full" name="sessionId" required defaultValue="">
        <NativeSelectOption value="">{m.library_vndb_progress_choose()}</NativeSelectOption>
        {choices.map(({ value, label }) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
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
      <div className="flex flex-wrap gap-2">
        {cursor && (
          <Button type="button" variant="outline" onClick={() => setCursors(cursors.slice(0, -1))}>
            {m.library_label_previous_page()}
          </Button>
        )}
        {page?.kind === 'occurrences' && page.next && (
          <Button type="button" variant="outline" onClick={() => setCursors([...cursors, page.next!])}>
            {m.library_progress_more()}
          </Button>
        )}
      </div>
    </>
  );
}
