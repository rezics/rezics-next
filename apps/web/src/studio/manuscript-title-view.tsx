import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref, type Locale } from '../paraglide/runtime.js';
import { useReaderVisit } from '../reader/lifetime';
import { PageHeading } from '../shell/page-heading';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { historicalReaderSource } from '../threads/historical-reader-provenance';
import { sameHostedViewer, type HostedOwnerViewer } from './hosted-contract';
import { TitleEditor, TitleManagement, type TitlePeople } from './manuscript-title-forms';
import type { TitleCommand, TitleRead, TitleReply, TitleRequest, TitleTransport } from './manuscript-title-contract';
import { titleCopy } from './manuscript-title-copy';
import { workbenchCopy } from './workbench-copy';
import './studio.css';

export type TitleVisit = {
  catalogueId: string;
  manage: boolean;
  locale: Locale;
  accountId: string;
  csrfToken: string;
};
type Props = TitleVisit & { transport: TitleTransport; people: TitlePeople };

export function ManuscriptTitle(props: Props) {
  const { catalogueId, manage, locale, accountId, csrfToken } = props;
  const source = historicalReaderSource(useQueryClient());
  const [origin] = useState(() => ({ source, reader: source.read(), accountId, csrfToken }));
  const visit = useReaderVisit(JSON.stringify([catalogueId, manage]), locale, getLocale);
  const current = useCallback(() => {
    const now = source.read();
    return (
      source === origin.source &&
      origin.csrfToken === csrfToken &&
      origin.accountId === accountId &&
      origin.reader.healthy &&
      now.healthy &&
      now.credentialMode === 'session' &&
      now.csrfReady &&
      now.state === 'signed-in' &&
      now.subject === accountId &&
      now.generation === origin.reader.generation &&
      visit.isCurrent()
    );
  }, [source, origin, csrfToken, accountId, visit]);
  const status = useSyncExternalStore<'active' | 'ended' | 'preparing'>(
    source.subscribe,
    () => (current() ? 'active' : 'ended'),
    () => 'preparing',
  );
  const copy = titleCopy[locale];
  return (
    <div className="mx-auto grid w-full max-w-xl gap-5 px-4 py-8">
      <PageHeading>{manage ? copy.manage : copy.edit}</PageHeading>
      {status === 'preparing' ? (
        <p role="status">{m.studio_account_preparing({}, { locale })}</p>
      ) : status === 'active' ? (
        <TitleSession {...props} current={current} />
      ) : (
        <p role="alert">{m.studio_authorization_changed({}, { locale })}</p>
      )}
      {manage ? (
        <a className="studio-skip min-h-10 w-fit" href={localizeHref('/studio?books=1', { locale })}>
          {m.studio_books_reopen({}, { locale })}
        </a>
      ) : null}
    </div>
  );
}

type Panel =
  | TitleRead
  | { state: 'reading' | 'denied' | 'stale' | 'unavailable' }
  | { state: 'uncertain'; command: TitleCommand };

function TitleSession({
  catalogueId,
  manage,
  accountId,
  locale,
  csrfToken,
  current,
  transport,
  people,
}: Props & { current: () => boolean }) {
  const id = useId();
  const options = { locale };
  const copy = titleCopy[locale];
  const [panel, setPanel] = useState<Panel>({ state: 'reading' });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [resume, setResume] = useState<'idle' | 'hidden' | 'checking'>('idle');
  useLoadingFeedback(busy, panel.state === 'reading' ? 'cover' : 'activity');
  const request = useRef<AbortController | null>(null);
  const viewer = useRef<HostedOwnerViewer | null>(null);
  const pending = useRef(false);
  const retire = useCallback(() => {
    request.current?.abort();
    request.current = null;
    pending.current = false;
    viewer.current = null;
  }, []);
  const unresolved = () => current() && pending.current;
  useAuthoringDeparture(
    unresolved,
    unresolved,
    id,
    retire,
    retire,
    undefined,
    workbenchCopy[locale].departure,
    (location) => JSON.stringify([location.pathname, location.search]),
  );

  // One operation owns this visit at a time. Keep an ambiguous command only for an exact replay.
  const run = useCallback(
    async (data: TitleRequest, previousTag?: string): Promise<TitleReply | null> => {
      if (request.current || !current()) return null;
      const controller = new AbortController();
      request.current = controller;
      const write = data.op === 'assign' || data.op === 'rename';
      pending.current = write;
      setBusy(true);
      const reply = await transport.send(data, controller.signal, csrfToken);
      if (controller.signal.aborted || !current()) return null;
      request.current = null;
      setBusy(false);
      pending.current = write && reply.state === 'uncertain';
      if (data.op === 'open' && document.visibilityState === 'visible') setResume('idle');
      switch (reply.state) {
        case 'ready':
          if (
            reply.viewer.accountId !== accountId ||
            (viewer.current && !sameHostedViewer(viewer.current, reply.viewer))
          ) {
            retire();
            setSaved(false);
            setPanel({ state: 'denied' });
            return null;
          }
          viewer.current = reply.viewer;
          if (previousTag && reply.etag !== previousTag) {
            setSaved(false);
            setPanel({ state: 'stale' });
            return null;
          }
          setPanel(reply);
          break;
        case 'denied':
          retire();
          setSaved(false);
          setPanel({ state: 'denied' });
          break;
        case 'uncertain':
          setPanel(write ? { state: 'uncertain', command: data } : { state: 'unavailable' });
          break;
        case 'unavailable':
        case 'stale':
          setPanel({ state: reply.state });
          break;
      }
      return reply;
    },
    [accountId, csrfToken, current, retire, transport],
  );

  const read = useCallback(
    (previousTag?: string) => run({ op: 'open', catalogueId, accountId, manage }, previousTag),
    [run, accountId, catalogueId, manage],
  );
  useEffect(() => {
    void read();
    return retire;
  }, [read, retire]);

  // A role can end while the browser session stays signed in. Revalidate before resuming the form.
  useEffect(() => {
    const change = () => setResume(document.visibilityState === 'visible' ? 'checking' : 'hidden');
    if (document.visibilityState === 'hidden') change();
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => {
    if (panel.state === 'ready' && resume === 'checking' && !busy) void read(panel.etag);
  }, [panel, busy, resume, read]);

  async function submit(command: TitleCommand) {
    setSaved(false);
    const reply = await run(command);
    if (reply?.state !== 'saved' || !current()) return;
    setPanel({ state: 'reading' });
    const after = await read();
    if (!current() || after?.state !== 'ready') return;
    const matches =
      command.op === 'rename'
        ? after.title === command.title
        : after.recipient?.kind === command.recipient?.kind &&
          after.recipient?.id === command.recipient?.id &&
          (command.recipient?.kind !== 'organization' ||
            (after.recipient?.kind === 'organization' && after.recipient.role === command.recipient.role));
    if (matches) setSaved(true);
    else setPanel({ state: 'stale' });
  }

  const notice =
    panel.state === 'stale'
      ? copy.stale
      : panel.state === 'denied'
        ? manage
          ? m.studio_book_denied({}, options)
          : copy.denied
        : panel.state === 'uncertain'
          ? m.studio_result_unknown({}, options)
          : panel.state === 'unavailable'
            ? m.studio_document_operation_unavailable({}, options)
            : null;
  const retry = panel.state === 'uncertain' ? panel.command : null;
  const selection = panel.state === 'ready' ? { catalogueId, expectedViewer: panel.viewer, etag: panel.etag } : null;
  return (
    <>
      {saved && manage && panel.state === 'ready' && resume === 'idle' ? (
        <p role="status">{m.access_saved({}, options)}</p>
      ) : null}
      {panel.state === 'reading' || (panel.state === 'ready' && resume !== 'idle') ? (
        <p role="status">{m.studio_account_preparing({}, options)}</p>
      ) : null}
      {notice ? (
        <div className="grid justify-items-start gap-3">
          <p role="alert">{notice}</p>
          <Button
            className="ui-control"
            disabled={busy}
            onClick={() => {
              if (retry) void submit(retry);
              else void read();
            }}
          >
            {retry ? m.studio_workspace_retry({}, options) : copy.reload}
          </Button>
        </div>
      ) : null}
      {panel.state === 'ready' && selection ? (
        <div key={panel.etag} className={resume === 'idle' ? 'grid min-w-0 gap-5' : 'hidden'} aria-busy={busy}>
          {manage ? (
            <TitleManagement
              locale={locale}
              catalogueId={catalogueId}
              view={panel}
              saved={saved}
              busy={busy}
              current={current}
              people={people}
              lookup={async (query, signal) => {
                if (!current() || signal.aborted) return null;
                setSaved(false);
                const result = await transport.send({ op: 'lookup', ...selection, query }, signal, csrfToken);
                if (!current() || signal.aborted) return null;
                if (result.state === 'found') return result.candidate;
                if (result.state === 'denied' || result.state === 'stale') setPanel({ state: result.state });
                else if (result.state !== 'missing') throw new Error('Title editor lookup unavailable');
                return null;
              }}
              assign={(recipient) => void submit({ op: 'assign', ...selection, key: crypto.randomUUID(), recipient })}
            />
          ) : (
            <TitleEditor
              locale={locale}
              title={panel.title}
              saved={saved}
              busy={busy}
              current={current}
              rename={(title) => void submit({ op: 'rename', ...selection, key: crypto.randomUUID(), title })}
            />
          )}
        </div>
      ) : null}
    </>
  );
}
