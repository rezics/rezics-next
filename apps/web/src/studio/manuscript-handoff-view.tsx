import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { bookIdLabel } from '../books/book-id-label';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref, type Locale } from '../paraglide/runtime.js';
import { useReaderVisit } from '../reader/lifetime';
import { ResourceIdentifier } from '../resource-identifier';
import { PageHeading } from '../shell/page-heading';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { historicalReaderSource } from '../threads/historical-reader-provenance';
import { sameHostedViewer, type HostedOwnerViewer } from './hosted-contract';
import { TitleEditor, HandoffManagement, type HandoffPeople } from './manuscript-handoff-forms';
import type {
  HandoffCommand,
  HandoffRead,
  HandoffReply,
  HandoffRequest,
  HandoffScope,
  HandoffTransport,
  OrderPage,
} from './manuscript-handoff-contract';
import { OrderList } from './manuscript-order-list';
import { orderCopy } from './manuscript-order-copy';
import { titleCopy } from './manuscript-title-copy';
import { workbenchCopy } from './workbench-copy';
import './studio.css';

export type HandoffVisit = {
  catalogueId: string;
  scope: HandoffScope;
  manage: boolean;
  locale: Locale;
  accountId: string;
  csrfToken: string;
};
type Props = HandoffVisit & { transport: HandoffTransport; people: HandoffPeople };

export function ManuscriptHandoff(props: Props) {
  const { catalogueId, scope, manage, locale, accountId, csrfToken } = props;
  const source = historicalReaderSource(useQueryClient());
  const [origin] = useState(() => ({ source, reader: source.read(), accountId, csrfToken }));
  const visit = useReaderVisit(JSON.stringify([catalogueId, scope, manage]), locale, getLocale);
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
  const copy = scope === 'order' ? orderCopy[locale] : titleCopy[locale];
  return (
    <div className="mx-auto grid w-full max-w-xl gap-5 px-4 py-8">
      <PageHeading>{manage ? copy.manage : copy.edit}</PageHeading>
      {status === 'preparing' ? (
        <p role="status">{m.studio_account_preparing({}, { locale })}</p>
      ) : status === 'active' ? (
        <HandoffSession {...props} current={current} />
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
  | (HandoffRead & { pages: OrderPage[]; saved: boolean })
  | { state: 'reading' | 'denied' | 'stale' | 'unavailable' }
  | { state: 'uncertain'; command: HandoffCommand };

type ReadOptions = {
  pages?: OrderPage[];
  previousTag?: string;
  confirm?: (read: HandoffRead) => boolean;
};

// An acknowledgement belongs to the confirmed read in this visit. Eligibility can
// change even when the outline and the editor's grant have the same validator.
function stillConfirmed(previous: Panel, next: HandoffRead, manage: boolean) {
  if (previous.state !== 'ready' || !previous.saved || previous.etag !== next.etag) return false;
  if (manage || next.scope !== 'order') return true;
  return (
    previous.scope === 'order' &&
    previous.revisionId === next.revisionId &&
    next.items[0]?.canSwapNext === true &&
    next.items[0].occurrenceId === previous.items[0]?.occurrenceId &&
    next.items[1]?.occurrenceId === previous.items[1]?.occurrenceId
  );
}

function HandoffSession({
  catalogueId,
  scope,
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
  const copy = scope === 'order' ? orderCopy[locale] : titleCopy[locale];
  const [panel, setPanel] = useState<Panel>({ state: 'reading' });
  const [busy, setBusy] = useState(false);
  const saved = panel.state === 'ready' && panel.saved;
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
  function clearSaved() {
    setPanel((view) => (view.state === 'ready' && view.saved ? { ...view, saved: false } : view));
  }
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
    async (data: HandoffRequest, options: ReadOptions = {}): Promise<HandoffReply | null> => {
      if (request.current || !current()) return null;
      const controller = new AbortController();
      request.current = controller;
      const write = data.op === 'assign' || data.op === 'rename' || data.op === 'swap';
      pending.current = write;
      setBusy(true);
      const reply = await transport.send(data, controller.signal, csrfToken);
      if (controller.signal.aborted || !current()) return null;
      request.current = null;
      setBusy(false);
      pending.current = write && reply.state === 'uncertain';
      if (data.op === 'open' && document.visibilityState === 'visible') setResume('idle');
      switch (reply.state) {
        case 'ready': {
          if (
            reply.scope !== scope ||
            reply.viewer.accountId !== accountId ||
            (viewer.current && !sameHostedViewer(viewer.current, reply.viewer))
          ) {
            retire();
            setPanel({ state: 'denied' });
            return null;
          }
          viewer.current = reply.viewer;
          const { previousTag, pages = [], confirm } = options;
          if (
            (previousTag && reply.etag !== previousTag) ||
            (confirm && !confirm(reply)) ||
            (reply.scope === 'order' && pages.some((page) => 'cursor' in page && page.cursor === reply.nextCursor))
          ) {
            setPanel({ state: 'stale' });
            return null;
          }
          setPanel((previous) => ({ ...reply, pages, saved: !!confirm || stillConfirmed(previous, reply, manage) }));
          break;
        }
        case 'denied':
          retire();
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
    [accountId, scope, manage, csrfToken, current, retire, transport],
  );

  const read = useCallback(
    (options: ReadOptions = {}) => {
      const page = options.pages?.at(-1);
      return run({ op: 'open', scope, catalogueId, accountId, manage, ...(page ? { page } : {}) }, options);
    },
    [run, accountId, catalogueId, manage, scope],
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
    if (panel.state === 'ready' && resume === 'checking' && !busy)
      void read({ previousTag: panel.etag, pages: panel.pages });
  }, [panel, busy, resume, read]);

  async function submit(command: HandoffCommand) {
    clearSaved();
    const reply = await run(command);
    if (reply?.state !== 'saved' || !current()) return;
    setPanel({ state: 'reading' });
    const confirm = (after: HandoffRead) =>
      command.op === 'swap'
        ? after.scope === 'order' &&
          after.revisionId === reply.revisionId &&
          after.items[0]?.occurrenceId === command.secondOccurrenceId &&
          after.items[0].canSwapNext &&
          after.items[1]?.occurrenceId === command.firstOccurrenceId
        : command.op === 'rename'
          ? after.scope === 'title' && after.title === command.title
          : after.recipient?.kind === command.recipient?.kind &&
            after.recipient?.id === command.recipient?.id &&
            (command.recipient?.kind !== 'organization' ||
              (after.recipient?.kind === 'organization' && after.recipient.role === command.recipient.role));
    // The old continuation belongs to the previous revision. Anchor at the occurrence moved up.
    await read({ confirm, pages: command.op === 'swap' ? [{ focus: command.secondOccurrenceId }] : [] });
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
  const bookReference = id + '-book';
  const outline =
    panel.state === 'ready' && panel.scope === 'order' && selection ? (
      <OrderList
        bookReference={bookReference}
        locale={locale}
        view={panel}
        saved={saved && !manage}
        busy={busy}
        navigate={(pages) => {
          if (busy || !current()) return;
          clearSaved();
          void read({ previousTag: panel.etag, pages });
        }}
        swap={
          manage
            ? null
            : (firstOccurrenceId, secondOccurrenceId) => {
                if (busy || !current()) return;
                void submit({
                  op: 'swap',
                  ...selection,
                  firstOccurrenceId,
                  secondOccurrenceId,
                  key: crypto.randomUUID(),
                });
              }
        }
      />
    ) : null;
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
          {panel.scope === 'order' && (
            <p
              id={bookReference}
              className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground"
            >
              {bookIdLabel[locale]}
              <ResourceIdentifier full value={catalogueId} label={bookIdLabel[locale]} locale={locale} />
            </p>
          )}
          {manage ? (
            <HandoffManagement
              locale={locale}
              catalogueId={catalogueId}
              view={panel}
              saved={saved}
              busy={busy}
              current={current}
              people={people}
              outline={outline}
              lookup={async (query, signal) => {
                if (!current() || signal.aborted) return null;
                clearSaved();
                const result = await transport.send({ op: 'lookup', scope, ...selection, query }, signal, csrfToken);
                if (!current() || signal.aborted) return null;
                if (result.state === 'found') return result.candidate;
                if (result.state === 'denied' || result.state === 'stale') setPanel({ state: result.state });
                else if (result.state !== 'missing') throw new Error('Editor lookup unavailable');
                return null;
              }}
              assign={(recipient) =>
                void submit({ op: 'assign', scope, ...selection, key: crypto.randomUUID(), recipient })
              }
            />
          ) : panel.scope === 'order' ? (
            outline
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
