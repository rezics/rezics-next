import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { accountHref } from '../subject/subject-href';
import { useOperation } from '../kernel/exposure';
import { SubjectIdentity, SubjectCover, rowRatio } from './subject-row';
import { displayLibraryTitle } from './title';
import { RecordNavigation, useRecordPages } from './record-pages';
import { loadRecordEntries, loadRecordOwner, type RecordRow } from './record-entries-server';
import { RecordFilters, RecordFilter, ChangedRecordLink, type RecordSelection } from './record-links';
import { RecordVisibility, useRecordReturn } from './record-visibility';
import { audienceLabel, type RecordAudience } from './record-audience';
import { mutateSubjectLibrarySlot } from './subject-slot-actions';
import type { SubjectLibraryMutation } from './subject-slot-contract';

type StatusChange = SubjectLibraryMutation & { audience: RecordAudience };

export function RecordOwnerLink({ accountId }: { accountId: string }) {
  const handle = useQuery({
    queryKey: ['library-record-owner', accountId],
    queryFn: ({ signal }) => loadRecordOwner({ data: { accountId }, signal }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  if (!handle.isSuccess || handle.isFetching || !handle.data) return null;
  return (
    <a
      className="ui-control inline-flex max-w-full items-center wrap-anywhere text-sm font-medium text-primary hover:underline"
      href={accountHref(getLocale(), handle.data)}
    >
      @{handle.data}
    </a>
  );
}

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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ id: string; text: string; observed: number; moved?: RecordAudience } | null>(
    null,
  );
  const [retry, setRetry] = useState<StatusChange | null>(null);
  const flight = useRef(false);
  const locale = getLocale();
  const canEdit = useOperation('library_entry.put');
  const scope = selection.kind === 'everything' ? 'everything' : 'tracked';
  const position = useRecordPages(() => setMessage(null));
  const { cursor } = position;
  const name = (row?: RecordRow) =>
    row?.subject ? displayLibraryTitle(row.subject.label, locale).text : m.library_subject_unavailable();
  const query = useQuery({
    queryKey: ['library-records', viewer, sessionId, selection, cursor, locale],
    queryFn: ({ signal }) =>
      position.readPage(
        signal,
        (cursor) => {
          if (!current()) throw new Error('Library reader changed');
          return loadRecordEntries({ signal, data: { ...selection, scope, viewer, ...(cursor ? { cursor } : {}) } });
        },
        (page) => !page.records.length,
      ),
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  const focus = useRecordReturn(busy || query.isFetching);
  const locked = busy || !!retry || query.isFetching;
  const page = query.isSuccess && !query.isFetching ? query.data : undefined;
  const original =
    retry &&
    page?.records.find(
      (row) => row.subjectId === retry.subjectId && (row.incarnationId ?? null) === (retry.incarnationId ?? null),
    );
  useVisibleRead(retry, retry && !busy ? 0 : null, () => {
    if (current()) void query.refetch();
  });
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
    setMessage(null);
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
      if (!actual && selection.audience !== 'all') position.discardLaterPages();
      const confirmed =
        response.result === 'saved' &&
        (actual
          ? actual.audience === input.audience && (actual.incarnationId ?? null) === (input.incarnationId ?? null)
          : selection.audience !== 'all');
      const text = confirmed
        ? [m.settings_saved(), audienceLabel(input.audience), actual?.subject && name(actual)]
            .filter(Boolean)
            .join(' · ')
        : response.result === 'conflict' || response.result === 'saved'
          ? m.library_conflict()
          : m.library_dynamic_unavailable();
      setMessage({
        id: input.subjectId,
        text,
        observed: latest.dataUpdatedAt,
        ...(confirmed && !actual ? { moved: input.audience } : {}),
      });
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
  const receipt = page && message && message.observed === query.dataUpdatedAt && (
    <p tabIndex={-1} className="basis-full text-sm text-muted-foreground wrap-anywhere" role="status">
      {message.moved ? (
        <>
          {m.settings_saved()} · <ChangedRecordLink selection={selection} audience={message.moved} />
        </>
      ) : (
        message.text
      )}
    </p>
  );
  const ratio = rowRatio(page?.records.map((row) => row.subject) ?? []);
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
              <Link
                to="/library/records"
                activeOptions={{ exact: true }}
                className="ui-control flex items-center rounded-md px-3 wrap-anywhere hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
                aria-current={!state ? 'page' : undefined}
                search={base}
              >
                {m.library_state_all()}
              </Link>
              {stateOptions.map(([id, label]) => (
                <Link
                  to="/library/records"
                  activeOptions={{ exact: true }}
                  key={id}
                  aria-current={state === id && !_profile ? 'page' : undefined}
                  className="ui-control flex items-center rounded-md px-3 wrap-anywhere hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
                  search={{ ...base, state: id }}
                >
                  {label}
                </Link>
              ))}
              {state && (_profile || !stateOptions.some(([id]) => state === id)) && (
                <span className="inline-flex items-center font-medium">{page?.stateLabel ?? m.library_other()}</span>
              )}
            </nav>
          </RecordFilter>
        )}
      </RecordFilters>
      <section
        ref={(node) => {
          if (page) position.restore(node);
        }}
        tabIndex={-1}
        className="scroll-mt-20 space-y-3"
      >
        <RecordNavigation
          position={position}
          order={m.library_records_subject_order()}
          disabled={locked}
          next={page?.next}
          retry={query.isError ? () => void query.refetch() : undefined}
        />
        {!page?.records.some((row) => row.subjectId === message?.id) && receipt}
        {query.isError ? null : !page ? (
          <p role="status">{m.library_dynamic_retry_pending()}</p>
        ) : page.records.length === 0 ? (
          <p tabIndex={-1} role="status" className="text-sm text-muted-foreground">
            {m.library_diary_page_empty()}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {page.records.map((row, index) => {
              const key = row.incarnationId ? row.subjectId + '/' + row.incarnationId : row.subjectId;
              const status = row.label ?? stateOptions.find(([id]) => id === row.state)?.[1] ?? m.library_other();
              return (
                <li
                  key={key}
                  data-record-key={row.subject && !selection.accountId ? key : undefined}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 focus-within:bg-muted/60"
                >
                  <SubjectIdentity
                    subject={row.subject}
                    size="xs"
                    ratio={ratio}
                    onVisit={selection.accountId ? undefined : (event) => position.visit(event, key, index)}
                  >
                    {row.state && (
                      <Link
                        to="/library/records"
                        activeOptions={{ exact: true }}
                        className="hover:underline"
                        search={row.state === state ? selection : { ...base, kind: 'tracked', state: row.state }}
                      >
                        {status}
                      </Link>
                    )}
                  </SubjectIdentity>
                  {!selection.accountId && row.state && row.revision && (
                    <RecordVisibility
                      id={row.subjectId}
                      title={name(row)}
                      visual={<SubjectCover subject={row.subject} ratio={ratio} size="xs" />}
                      detail={[row.subject?.typeLabel, status].filter(Boolean).join(' · ')}
                      value={row.audience}
                      disabled={locked || !canEdit || !csrf || (!row.subject && row.audience === 'private')}
                      onSave={(next) => change(row, next)}
                    />
                  )}
                  {message?.id === row.subjectId && receipt}
                </li>
              );
            })}
          </ul>
        )}
        {retry && (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <p className="w-full wrap-anywhere">
              <strong>
                {name(original)} · {audienceLabel(retry.audience)}
              </strong>{' '}
              {m.library_record_unconfirmed()}
            </p>
            <Button
              variant="outline"
              disabled={
                busy ||
                query.isFetching ||
                !canEdit ||
                !csrf ||
                !original ||
                (retry.audience === 'public' && !original.subject)
              }
              onClick={() => void write(retry)}
            >
              {m.settings_privacy_retry_original()}
            </Button>
            <Button
              variant="outline"
              disabled={busy || query.isFetching}
              onClick={() => {
                focus.remember(retry.subjectId);
                setRetry(null);
              }}
            >
              {m.settings_watches_dismiss_retry()}
            </Button>
          </div>
        )}
        {page && page.records.length > 4 && <RecordNavigation position={position} disabled={locked} next={page.next} />}
      </section>
    </section>
  );
}
