import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import { readingDate } from '../../reading-schedule';
import { readGuideDeadline } from './guide-start-query';
import type { Deadline } from './reading-plan';
import { PreparationIntake, PreparationDownload } from './session-file-review';
import { ForgetSession } from './session-preparation';
import { savedSessions, sessionKey, type SessionNote } from './session-notes';

export function SavedReadings({ collectionId }: { collectionId?: string }) {
  const [rows, setRows] = useState<SessionNote[]>([]);
  const [revision, refresh] = useState(0);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>();
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    function read() {
      setRows(
        (savedSessions() ?? [])
          .filter((row) => !collectionId || row.collectionId === collectionId)
          .sort((a, b) => a.day.localeCompare(b.day)),
      );
    }
    read();
    window.addEventListener('storage', read);
    window.addEventListener('pageshow', read);
    return () => {
      window.removeEventListener('storage', read);
      window.removeEventListener('pageshow', read);
    };
  }, [collectionId, open, revision]);
  const intake = (
    <PreparationIntake key={collectionId} collectionId={collectionId} saved={() => refresh((v) => v + 1)} />
  );
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.guide, row.title, row.chapter, row.day],
  );
  return (
    <>
      {rows.length > 0 && (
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
            {m.collection_session_list({ count: rows.length })}
          </LibraryDisclosureSummary>
          {open && (
            <>
              <p className="mb-2 text-muted-foreground">{m.collection_session_scope()}</p>
              <ol className="divide-y border-y">
                {rows.map((row) => (
                  <li key={sessionKey(row)} className="py-2 wrap-anywhere">
                    <details
                      name="saved-reading"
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
                          row={row}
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
      )}
      {intake}
    </>
  );
}

function ReadingCheck({ row, forgotten }: { row: SessionNote; forgotten: () => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const moveFocus = useRef(false);
  const [result, setResult] = useState<Deadline | null | 'error'>();
  const [retry, setRetry] = useState(0);
  const { collectionId, id } = row;
  useEffect(() => {
    if (!retry) return;
    const request = new AbortController();
    readGuideDeadline({ data: { collectionId, memberId: id }, signal: request.signal }).then(
      (value) => {
        if (request.signal.aborted) return;
        moveFocus.current = trigger.current === document.activeElement;
        setResult(value);
      },
      () => {
        if (!request.signal.aborted) setResult('error');
      },
    );
    return () => request.abort();
  }, [collectionId, id, retry]);
  useEffect(() => {
    if (moveFocus.current && result && result !== 'error') link.current?.focus();
    moveFocus.current = false;
  }, [result]);
  const pending = retry > 0 && result === undefined;
  return (
    <div className="space-y-2 py-2">
      {row.question && <p className="border-s-2 ps-3 whitespace-pre-wrap">{row.question}</p>}
      {result === null && <p role="status">{m.collection_session_missing()}</p>}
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
        <ForgetSession row={row} forgotten={forgotten} />
      </div>
      <PreparationDownload row={row} />
    </div>
  );
}
