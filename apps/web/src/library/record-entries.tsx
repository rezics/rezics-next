import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useOperation } from '../kernel/exposure';
import { SubjectRef } from './subject-ref';
import { loadRecordEntries, type RecordRow } from './record-entries-server';
import { RecordFilters, RecordFilter, recordHref, type RecordSelection } from './record-links';
import { RecordVisibility, useRecordReturn } from './record-visibility';
import { audienceLabel, type RecordAudience } from './record-audience';
import { mutateSubjectLibrarySlot } from './subject-slot-actions';
import type { SubjectLibraryMutation } from './subject-slot';

type StatusChange = SubjectLibraryMutation & { audience: RecordAudience };

export function RecordEntries({
  selection,
  viewer,
  sessionId,
  csrf,
  current,
}: {
  selection: RecordSelection;
  sessionId: number | null;
  viewer: string | null;
  csrf: string | null;
  current: () => boolean;
}) {
  const [pages, setPages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState<StatusChange | null>(null);
  const flight = useRef(false);
  const locale = getLocale();
  const canEdit = useOperation('library_entry.put');
  const scope = selection.kind === 'everything' ? 'everything' : 'tracked';
  const cursor = pages.at(-1);
  const query = useQuery({
    queryKey: ['library-records', viewer, sessionId, selection, cursor, locale],
    queryFn: ({ signal }) =>
      loadRecordEntries({ signal, data: { ...selection, scope, viewer, ...(cursor ? { cursor } : {}) } }),
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  const focus = useRecordReturn(busy || query.isFetching);
  const locked = busy || !!retry || query.isFetching;
  const page = query.isSuccess && !query.isFetching ? query.data : undefined;
  const original = retry && page?.records.find((row) => row.subjectId === retry.subjectId);
  async function write(input: StatusChange) {
    if (
      flight.current ||
      !current() ||
      !csrf ||
      !canEdit ||
      input.expectedReader !== viewer ||
      input.expectedCredential !== csrf
    )
      return;
    focus.remember(input.subjectId);
    flight.current = true;
    setBusy(true);
    setMessage('');
    try {
      const response = await mutateSubjectLibrarySlot({ data: input, headers: { 'X-CSRF-Token': csrf } });
      if (!current()) return;
      if (response.result === 'unavailable') {
        setRetry(input);
        return;
      }
      setRetry(null);
      const latest = await query.refetch();
      if (!current() || !latest.isSuccess) return;
      const actual = latest.data.records.find((row) => row.subjectId === input.subjectId);
      if (response.result === 'saved' && (!actual || actual.audience === input.audience))
        setMessage([m.settings_saved(), audienceLabel(input.audience)].join(' · '));
      else
        setMessage(
          response.result === 'conflict' || response.result === 'saved'
            ? m.library_conflict()
            : m.library_dynamic_unavailable(),
        );
    } catch {
      if (current()) setRetry(input);
    } finally {
      flight.current = false;
      setBusy(false);
    }
  }
  function change(row: RecordRow, audience: RecordAudience) {
    if (locked || !row.state || !row.revision || !csrf || !viewer || selection.accountId || row.audience === audience)
      return;
    void write({
      intent: 'entry',
      action: 'save',
      state: row.state,
      revision: row.revision,
      subjectId: row.subjectId,
      audience,
      ...(row.incarnationId ? { incarnationId: row.incarnationId } : {}),
      expectedReader: viewer,
      expectedCredential: csrf,
      idempotencyKey: crypto.randomUUID(),
    });
  }
  const stateOptions = page?.states.length
    ? page.states
    : ([
        ['planned', m.library_state_planned()],
        ['in_progress', m.library_state_in_progress()],
        ['completed', m.library_state_completed()],
        ['paused', m.library_state_paused()],
        ['dropped', m.library_state_dropped()],
      ] as const);
  const { state, profileId: _profile, ...base } = selection;
  return (
    <section ref={focus.restore} tabIndex={-1} className="space-y-3">
      <RecordFilters selection={selection}>
        {scope === 'tracked' && (
          <RecordFilter
            title={m.library_column_status()}
            value={
              state
                ? (page?.stateLabel ?? stateOptions.find(([id]) => id === state)?.[1] ?? m.library_other())
                : m.library_state_all()
            }
          >
            <nav className="grid p-1 text-sm" aria-label={m.library_nav_tracked_entries()}>
              <a
                className="ui-control flex items-center rounded-md px-3 wrap-anywhere hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
                aria-current={!state ? 'page' : undefined}
                href={recordHref(locale, base)}
              >
                {m.library_state_all()}
              </a>
              {stateOptions.map(([id, label]) => (
                <a
                  key={id}
                  aria-current={state === id && !_profile ? 'page' : undefined}
                  className="ui-control flex items-center rounded-md px-3 wrap-anywhere hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
                  href={recordHref(locale, { ...base, state: id })}
                >
                  {label}
                </a>
              ))}
              {state && (_profile || !stateOptions.some(([id]) => state === id)) && (
                <span className="inline-flex items-center font-medium">{page?.stateLabel ?? m.library_other()}</span>
              )}
            </nav>
          </RecordFilter>
        )}
      </RecordFilters>
      {query.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          {m.library_dynamic_unavailable()}
          <Button variant="outline" onClick={() => void query.refetch()}>
            {m.settings_retry()}
          </Button>
        </div>
      ) : !page ? (
        <p role="status">{m.library_dynamic_retry_pending()}</p>
      ) : page.records.length === 0 ? (
        <p tabIndex={-1} role="status" className="text-sm text-muted-foreground">
          {m.library_diary_page_empty()}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {page.records.map((row) => {
            const status = row.label ?? stateOptions.find(([id]) => id === row.state)?.[1] ?? m.library_other();
            return (
              <li key={row.subjectId} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                  <SubjectRef subject={row.subject} />
                  {row.state && (
                    <a
                      className="block w-fit text-sm text-muted-foreground hover:underline"
                      href={recordHref(locale, { ...base, kind: 'tracked', state: row.state })}
                    >
                      {status}
                    </a>
                  )}
                </div>
                {!selection.accountId && row.state && row.revision && (
                  <RecordVisibility
                    id={row.subjectId}
                    title={row.subject?.label ?? m.library_subject_unavailable()}
                    detail={status}
                    value={row.audience}
                    disabled={locked || !canEdit || !csrf || (!row.subject && row.audience === 'private')}
                    onSave={(next) => change(row, next)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {message && (
        <p tabIndex={-1} className="text-sm text-muted-foreground" role="status">
          {message}
        </p>
      )}
      {retry && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="w-full wrap-anywhere">
            <strong>
              {original?.subject?.label ?? m.library_subject_unavailable()} · {audienceLabel(retry.audience)}
            </strong>{' '}
            {m.following_lists_uncertain()}
          </p>
          <Button
            variant="outline"
            disabled={busy || !canEdit || !csrf || !original || (retry.audience === 'public' && !original.subject)}
            onClick={() => void write(retry)}
          >
            {m.settings_privacy_retry_original()}
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              focus.remember(retry.subjectId);
              setRetry(null);
              void query.refetch();
            }}
          >
            {m.library_entry_management_refresh()}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {cursor && (
          <Button
            variant="outline"
            disabled={locked}
            onClick={() => {
              setMessage('');
              setPages([]);
            }}
          >
            {m.library_entries_first_page()}
          </Button>
        )}
        {pages.length > 1 && (
          <Button
            variant="outline"
            disabled={locked}
            onClick={() => {
              setMessage('');
              setPages((p) => p.slice(0, -1));
            }}
          >
            {m.library_dynamic_page_reader_previous()}
          </Button>
        )}
        {page?.next && (
          <Button
            variant="outline"
            disabled={locked}
            onClick={() => {
              setMessage('');
              setPages((p) => [...p.slice(-7), page.next!]);
            }}
          >
            {m.library_next_page()}
          </Button>
        )}
      </div>
    </section>
  );
}
