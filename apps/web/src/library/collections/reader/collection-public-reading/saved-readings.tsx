import { sameReadingStop } from '@rezics/operations/resource';
import { AccountSync } from '../../../../account-sync';
import { refreshShelf } from './reading-shelf';
import { shelfLabels } from './reading-shelf-labels';
import { useReadingShelf, useShelfRevision } from './use-reading-shelf';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import { readingDate } from '../../reading-schedule';
import { currentSession } from './session-file';
import { PreparationIntake, PreparationDownload, PreparationReview } from './session-file-review';
import { ForgetSession } from './session-preparation';
import { savedSessions, sessionKey, type Session, type SessionNote } from './session-notes';

export function SavedReadings({ collectionId }: { collectionId?: string }) {
  const { owner, adapter } = useReadingShelf();
  return (
    <>
      {!collectionId && adapter && (
        <AccountSync key={adapter.owner} adapter={adapter} onApplied={refreshShelf} explain={shelfLabels().consent} />
      )}
      {owner && <Shelf key={owner} owner={owner} collectionId={collectionId} />}
      <Shelf key={owner ? 'device-' + owner : 'device'} owner={null} collectionId={collectionId} copyTo={owner} />
      <PreparationIntake key={JSON.stringify([owner, collectionId])} owner={owner} collectionId={collectionId} />
    </>
  );
}

function Shelf({
  owner,
  collectionId,
  copyTo,
}: {
  owner: string | null;
  collectionId: string | undefined;
  copyTo?: string | null;
}) {
  const [rows, setRows] = useState<SessionNote[]>([]);
  const revision = useShelfRevision();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>();
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    setRows(
      (savedSessions(owner) ?? [])
        .filter((row) => !collectionId || row.collectionId === collectionId)
        .sort((a, b) => a.day.localeCompare(b.day)),
    );
  }, [collectionId, open, revision, owner]);
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.guide, row.title, row.chapter, row.day],
  );
  if (!owner && !rows.length) return null;
  return (
    <details
      className="min-w-0 max-w-prose text-sm"
      data-saved-readings
      onToggle={(event) => {
        if (event.currentTarget !== event.target) return;
        setOpen(event.currentTarget.open);
        setSelected(undefined);
      }}
    >
      <LibraryDisclosureSummary ref={heading} className="font-medium">
        {owner ? shelfLabels().account + ' (' + rows.length + ')' : m.collection_session_list({ count: rows.length })}
      </LibraryDisclosureSummary>
      {open && (
        <>
          <p className="mb-2 text-muted-foreground">
            {owner ? (collectionId ? shelfLabels().scope : shelfLabels().consent) : m.collection_session_scope()}
          </p>
          <ol className="divide-y border-y">
            {rows.map((row) => (
              <li key={sessionKey(row)} className="py-2 wrap-anywhere">
                <details
                  name={owner ? 'account-reading' : 'saved-reading'}
                  onToggle={(event) => {
                    if (event.currentTarget !== event.target) return;
                    const key = sessionKey(row);
                    if (event.currentTarget.open) setSelected(key);
                    else setSelected((current) => (current === key ? undefined : current));
                  }}
                >
                  <LibraryDisclosureSummary>
                    <span className="grid min-w-0 gap-1 text-start">
                      <span className="font-semibold">
                        {readingDate(row.day, getLocale())} · {row.chapter}
                      </span>
                      <span>
                        {row.title} · {row.guide}
                      </span>
                      <span className="text-muted-foreground">
                        {row.finished ? m.collection_session_finished() : m.collection_session_todo()}
                      </span>
                    </span>
                  </LibraryDisclosureSummary>
                  {selected === sessionKey(row) && (
                    <ReadingCheck
                      key={JSON.stringify(row)}
                      row={row}
                      owner={owner}
                      copyTo={copyTo}
                      forgotten={() => {
                        heading.current?.focus();
                        setRows(rows.filter((item) => item !== row));
                      }}
                    />
                  )}
                </details>
                {peers.has(row.id) && <ResourceIdentifier value={row.id} peers={peers.get(row.id)} />}
              </li>
            ))}
          </ol>
        </>
      )}
    </details>
  );
}

function ReadingCheck({
  row,
  forgotten,
  owner,
  copyTo,
}: {
  row: SessionNote;
  forgotten: () => void;
  owner: string | null;
  copyTo: string | null | undefined;
}) {
  const [copy, setCopy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const moveFocus = useRef(false);
  const [result, setResult] = useState<Session | null | 'error'>();
  const [retry, setRetry] = useState(0);
  const { collectionId, id } = row;
  useEffect(() => {
    if (!retry) return;
    const request = new AbortController();
    currentSession({ collectionId, id }, request.signal).then(
      (value) => {
        if (request.signal.aborted) return;
        moveFocus.current = trigger.current === document.activeElement;
        setResult(value?.target === row.target ? value : null);
      },
      () => {
        if (!request.signal.aborted) setResult('error');
      },
    );
    return () => request.abort();
  }, [collectionId, id, retry, row.target]);
  useEffect(() => {
    if (moveFocus.current && result && result !== 'error') link.current?.focus();
    moveFocus.current = false;
  }, [result]);
  const pending = retry > 0 && result === undefined;
  return (
    <div className="space-y-2 py-2">
      {!copy && (
        <>
          {row.question && <p className="border-s-2 ps-3 whitespace-pre-wrap">{row.question}</p>}
          {result === null && <p role="status">{m.collection_session_missing()}</p>}
          {result && result !== 'error' && !sameReadingStop(result, row) && (
            <p role="status">{m.collection_session_reassigned()}</p>
          )}
          {result === 'error' && <p role="alert">{m.collection_lists_agenda_error()}</p>}
          {pending && <p role="status">{m.collection_lists_agenda_loading()}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {result && result !== 'error' ? (
              <a
                ref={link}
                href={collectionSharedMemberAddress('/' + getLocale() + '/collections/' + collectionId, id)}
                className="ui-control inline-flex min-w-0 items-center font-medium text-primary underline underline-offset-4"
              >
                {m.collection_session_current({
                  value: [readingDate(result.day, getLocale()), result.chapter, result.title].join(' · '),
                })}
              </a>
            ) : (
              <Button
                type="button"
                className="ui-control h-auto whitespace-normal"
                ref={trigger}
                aria-disabled={pending}
                variant="outline"
                onClick={() => {
                  if (pending) return;
                  setResult(undefined);
                  setRetry(retry + 1);
                }}
              >
                {m.collection_session_check()}
              </Button>
            )}
            <ForgetSession owner={owner} row={row} forgotten={forgotten} />
          </div>
        </>
      )}
      {copyTo && (
        <details
          onToggle={(event) => {
            if (event.currentTarget === event.target) setCopy(event.currentTarget.open);
          }}
        >
          <LibraryDisclosureSummary>{shelfLabels().copy}</LibraryDisclosureSummary>
          {copy && <PreparationReview file={row} owner={copyTo} fromDevice />}
        </details>
      )}
      {!copy && <PreparationDownload row={row} />}
    </div>
  );
}
