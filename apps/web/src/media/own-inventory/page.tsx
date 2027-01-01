import { useOperation } from '../../kernel/exposure';
import { PageContent } from '../../shell/page-content';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { Link, useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import {
  ChevronDownIcon,
  FileImageIcon,
  UserRoundIcon,
  BookOpenIcon,
  FlagIcon,
  ImageIcon,
  ArrowUpRightIcon,
} from 'lucide-react';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { useAdmittedPageTrail } from '../../search/use-admitted-page-trail';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import type { PageTrail } from '../../search/visited-pages';
import { PageHeading } from '../../shell/page-heading';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { executeOwnMediaErase, type OwnMediaEraseResult, type OwnMediaRead } from './actions';
import { useOwnMediaCurrentOrigin, type ReadWindow } from './current-origin';
import {
  eraseIntentFor,
  indexOwnMediaPage,
  OWN_MEDIA_SOURCE,
  advisedMediaDestinations,
  type OwnMediaEraseIntent,
} from './inventory';
import type { OwnMediaInventoryEntry, OwnMediaInventoryPage } from './wire';

type EraseCall = (input: { data: OwnMediaEraseIntent }) => Promise<OwnMediaEraseResult>;
export type OwnMediaTransport = { read: ReadWindow; erase: EraseCall };
export const OwnMediaTransportContext = createContext<OwnMediaTransport | null>(null);

type Props = {
  initial: OwnMediaRead | null;
  cursor: string | null;
  invalidAddress?: boolean;
};

export function CurrentViewerOwnMediaPage({ initial, cursor, invalidAddress = false }: Props) {
  const transport = useContext(OwnMediaTransportContext);
  const origin = useOwnMediaCurrentOrigin(initial, cursor, invalidAddress, transport?.read);
  return <OwnMediaVisit key={origin.visitKey} origin={origin} onErase={transport?.erase ?? executeOwnMediaErase} />;
}

type Cursor = string | null;
type Movement = { from: Cursor; target: Cursor; keyboard: boolean };

/** Only coordinates survive a cursor change. The current address and response still own every row. */
function OwnMediaVisit({
  origin,
  onErase,
}: {
  origin: ReturnType<typeof useOwnMediaCurrentOrigin>;
  onErase: EraseCall;
}) {
  const storage = useOperation('drive.read');
  const staged = useRef<Movement | null>(null);
  const { cursor, state, page, isCurrent } = origin;
  const movement = staged.current;
  const reset = state === 'denied' || state === 'signed-out' || state === 'invalid-cursor';
  const trail = useAdmittedPageTrail(
    origin.visitKey,
    cursor ?? undefined,
    page?.nextCursor ?? null,
    reset ? 'reset' : page && state === 'ready' && isCurrent() ? 'ready' : 'pending',
  );
  const focus = movement?.target === cursor && movement.keyboard;
  useLayoutEffect(() => {
    if (reset) {
      staged.current = null;
      return;
    }
    if (movement && cursor !== movement.target && cursor !== movement.from) staged.current = null;
    if (!page || state !== 'ready' || !isCurrent()) return;
    if (movement?.target === cursor) staged.current = null;
  });
  return (
    <OwnMediaInventoryWorkspace
      key={origin.viewKey}
      storage={storage}
      state={state}
      page={page}
      cursor={cursor}
      subject={origin.subject}
      locale={origin.locale}
      viewKey={origin.viewKey}
      isCurrent={isCurrent}
      onRefresh={origin.refresh}
      canRefresh={origin.canRefresh}
      onErase={onErase}
      trail={trail}
      focusAfterMove={focus}
      onMove={(target, keyboard) => {
        staged.current = { from: cursor, target, keyboard };
      }}
    />
  );
}

type RemovalEpisode = {
  intent: OwnMediaEraseIntent;
  identity: string;
  viewKey: string;
  current: () => boolean;
  send: EraseCall;
  retired?: boolean;
};

type Selection = { id: string; identity: string; viewKey: string };
type Feedback = {
  kind: 'acknowledged' | 'uncertain' | 'denied' | 'concealed' | 'stale' | 'signed-out';
  file: string;
  short: string | null;
};
const emptyRows = new Map<string, OwnMediaInventoryEntry>();

function mediaIdentity(entry: OwnMediaInventoryEntry): string {
  return JSON.stringify([entry.id, entry.purpose, entry.container?.kind ?? null, entry.container?.id ?? null]);
}

function statusText(state: OwnMediaRead['state']): string {
  switch (state) {
    case 'preparing':
      return m.own_media_preparing();
    case 'signed-out':
      return m.own_media_signed_out();
    case 'denied':
      return m.own_media_denied();
    case 'invalid-cursor':
      return m.own_media_restart();
    case 'unavailable':
      return m.own_media_unavailable();
    case 'ready':
      return '';
  }
}

function purposeText(purpose: OwnMediaInventoryEntry['purpose']): string | undefined {
  switch (purpose) {
    case 'post-image':
      return m.own_media_kind_post_image();
    case 'blog-image':
    case 'manuscript-image':
      return m.editor_image();
    case 'knowledge-image':
      return m.rw_copies_knowledge_image();
    case 'avatar':
      return m.own_media_kind_avatar();
    case 'realm-icon':
      return m.own_media_kind_realm_icon();
    case 'realm-banner':
      return m.own_media_kind_realm_banner();
    case 'zone-avatar':
      return m.zone_editor_avatar();
    case 'zone-header-artwork':
      return m.zone_editor_header_artwork();
    case 'cover':
      return m.own_media_kind_cover();
  }
}

function fileIcon(purpose: OwnMediaInventoryEntry['purpose']) {
  switch (purpose) {
    case 'avatar':
    case 'zone-avatar':
      return UserRoundIcon;
    case 'realm-icon':
    case 'realm-banner':
    case 'zone-header-artwork':
      return FlagIcon;
    case 'cover':
    case 'knowledge-image':
    case 'manuscript-image':
      return BookOpenIcon;
    case 'blog-image':
    case 'post-image':
      return ImageIcon;
    default:
      return FileImageIcon;
  }
}

function stateDot(state: OwnMediaInventoryEntry['state']) {
  const color =
    state === 'available'
      ? 'bg-success'
      : state === 'rejected'
        ? 'bg-destructive'
        : state === 'uploaded'
          ? 'bg-destination'
          : 'bg-muted-foreground';
  return 'size-2 shrink-0 rounded-full ' + color;
}

function variantLabel(variant: string, locale: string) {
  const [encoding, width] = variant.split('-');
  return (encoding === 'webp' ? 'WebP' : 'AVIF') + ' · ' + new Intl.NumberFormat(locale).format(Number(width)) + ' px';
}

function previewHref(destinations: ReturnType<typeof advisedMediaDestinations>) {
  // Only derivatives are inline images. The original is a separate attachment.
  const width = (variant: string) => Number(variant.split('-')[1]);
  return destinations
    .filter(({ variant }) => variant !== 'original')
    .sort((a, b) => width(a.variant) - width(b.variant))[0]?.href;
}

function stateText(state: OwnMediaInventoryEntry['state']): string {
  switch (state) {
    case 'reserved':
      return m.own_media_state_reserved();
    case 'uploaded':
      return m.own_media_state_uploaded();
    case 'available':
      return m.own_media_state_available();
    case 'rejected':
      return m.own_media_state_rejected();
    case 'erased':
      return m.own_media_state_erased();
  }
}

function dateText(value: string | null, locale: string, brief = false): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(
        locale,
        brief ? { year: 'numeric', month: 'numeric', day: 'numeric' } : { dateStyle: 'medium', timeStyle: 'short' },
      ).format(date)
    : null;
}

function sizeText(value: number | null, locale: string): string | null {
  if (value === null || !Number.isSafeInteger(value) || value < 0) return null;
  if (value < 1024) return `${new Intl.NumberFormat(locale).format(value)} B`;
  const units = ['KB', 'MB', 'GB'] as const;
  let amount = value;
  let unit = 'B';
  for (const next of units) {
    amount /= 1024;
    unit = next;
    if (amount < 1024 || next === 'GB') break;
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(amount)} ${unit}`;
}

function fileDescription(entry: OwnMediaInventoryEntry, locale: string, brief = false) {
  return [
    purposeText(entry.purpose),
    dateText(entry.createdAt, locale, brief),
    sizeText(entry.actualByteCount ?? entry.declaredByteCount, locale),
  ]
    .filter(Boolean)
    .join(' · ');
}

function containerText(kind: NonNullable<OwnMediaInventoryEntry['container']>['kind']): string {
  switch (kind) {
    case 'thread':
      return m.own_media_container_thread();
    case 'post':
      return m.own_media_container_post();
    case 'realm':
      return m.own_media_container_realm();
    case 'account':
      return m.own_media_container_account();
  }
}

function KnowledgeUploadGuidance({ canRetry }: { canRetry: boolean }) {
  return (
    <dl className="grid gap-3 @min-[42rem]/media:grid-cols-2 @min-[42rem]/media:gap-6">
      {canRetry && (
        <div>
          <dt className="font-medium">{m.own_media_knowledge_editor_open()}</dt>
          <dd>
            {m.own_media_knowledge_processing({
              retry: m.editor_retry_upload(),
              dismiss: m.editor_dismiss_upload(),
            })}
          </dd>
        </div>
      )}
      <div>
        <dt className="font-medium">{m.own_media_knowledge_editor_closed()}</dt>
        <dd>{m.own_media_knowledge_reopen({ knowledge: m.rw_knowledge_notebooks() })}</dd>
      </div>
    </dl>
  );
}

function RemovalConfirmation({
  entry,
  locale,
  short,
  preview,
  isCurrent,
  busy,
  onCancel,
  onConfirm,
}: {
  entry: OwnMediaInventoryEntry;
  locale: string;
  short: string | null;
  preview: string | undefined;
  isCurrent: () => boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [state, setState] = useState<'closed' | 'loading' | 'ready' | 'failed'>('closed');
  const requested = state !== 'closed';
  const open = requested && state !== 'failed';
  const description = fileDescription(entry, locale);
  const target = useId();
  const review = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    cancel.current?.focus();
  }, []);
  useLayoutEffect(() => {
    // Keep the file and both decisions above the phone navigation when the image opens.
    review.current?.scrollIntoView?.({ block: 'nearest' });
  }, [requested]);

  return (
    <div
      ref={review}
      className="grid min-w-0 scroll-mt-20 scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)] justify-items-start gap-2"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <div id={target}>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <strong>{m.own_media_confirm_target()}</strong>
          {short && <bdi className="font-mono text-xs">{short}</bdi>}
        </div>
        <p>{description}</p>
        {entry.purpose === 'knowledge-image' && <p className="mt-2 max-w-prose">{m.own_media_knowledge_remove()}</p>}
      </div>
      {preview ? (
        <Button
          variant="outline"
          className="ui-control"
          aria-expanded={open}
          aria-controls={open ? target + '-preview' : undefined}
          aria-describedby={target}
          onClick={() => {
            if (isCurrent()) setState(open ? 'closed' : 'loading');
          }}
        >
          <ImageIcon aria-hidden="true" />
          {open ? m.own_media_preview_hide() : m.own_media_preview_image()}
        </Button>
      ) : null}
      {preview && open ? (
        <div
          id={target + '-preview'}
          className="grid h-[min(12rem,30svh)] w-full max-w-80 grid-cols-1 grid-rows-1 items-center"
        >
          {state === 'loading' ? <span role="status">{m.own_media_preview_loading()}</span> : null}
          <img
            className="max-h-full max-w-full rounded-lg object-contain"
            src={preview}
            alt={short ? description + ' · ' + short : description}
            hidden={state !== 'ready'}
            onLoad={() => setState(isCurrent() ? 'ready' : 'closed')}
            onError={() => setState('failed')}
          />
        </div>
      ) : state === 'failed' || (!preview && entry.state === 'available') ? (
        // Keep Confirm out of the spot just tapped to check the image, even on a quick failure.
        <p
          role="status"
          className={
            preview ? 'grid min-h-[min(12rem,30svh)] w-full max-w-80 items-center rounded-lg bg-muted p-3' : undefined
          }
        >
          {m.own_media_preview_unavailable()}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          className="ui-control"
          ref={cancel}
          variant="outline"
          aria-describedby={target}
          onClick={onCancel}
          disabled={busy}
        >
          {m.own_media_cancel()}
        </Button>
        <Button
          className="ui-control"
          variant="destructive"
          aria-describedby={target}
          onClick={onConfirm}
          disabled={!isCurrent() || busy}
        >
          {busy ? m.own_media_removing() : m.own_media_confirm_remove()}
        </Button>
      </div>
    </div>
  );
}

export function OwnMediaInventoryWorkspace({
  storage = false,
  state,
  page,
  cursor,
  subject,
  locale,
  viewKey,
  isCurrent,
  onRefresh,
  canRefresh = isCurrent,
  trail,
  onMove,
  focusAfterMove,
  onErase,
}: {
  storage?: boolean;
  state: OwnMediaRead['state'];
  page: OwnMediaInventoryPage | null;
  cursor: string | null;
  subject: string | null;
  locale: string;
  viewKey: string;
  isCurrent: () => boolean;
  onRefresh: () => Promise<unknown>;
  canRefresh?: () => boolean;
  trail?: PageTrail | undefined;
  onMove?: (target: Cursor, keyboard: boolean) => void;
  focusAfterMove?: boolean;
  onErase: EraseCall;
}) {
  const router = useRouter();
  const owner = JSON.stringify([subject, cursor, locale, OWN_MEDIA_SOURCE]);
  const heading = useRef<HTMLHeadingElement>(null);
  const group = useId();
  const outcome = useRef<HTMLDivElement>(null);
  const focusOutcome = useRef(false);
  const retryFocus = useRef(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const restoreRemove = useRef(false);
  const rowButtons = useRef(new Map<string, HTMLButtonElement>());
  const [selection, setSelection] = useState<Selection | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const episodeRef = useRef<RemovalEpisode | null>(null);
  const [episode, setEpisode] = useState<RemovalEpisode | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingCommands = useRef(new Set<string>());
  let indexed: ReturnType<typeof indexOwnMediaPage> | null = null;
  let invalidPage = false;
  if (page) {
    try {
      indexed = indexOwnMediaPage(page);
    } catch {
      invalidPage = true;
    }
  }
  const rows = indexed?.entries ?? emptyRows;
  const ids = [...rows.keys()];
  // Several uploads can have the same purpose, day and displayed size. Keep those rows distinct.
  const ambiguous = identityPeers(
    [...rows.values()],
    (entry) => entry.id,
    (entry) => [fileDescription(entry, locale, true)],
  );
  const selectedEntry = selection ? (rows.get(selection.id) ?? null) : null;
  const selectedCurrent = Boolean(
    selection &&
    selectedEntry &&
    selection.viewKey === viewKey &&
    selection.identity === mediaIdentity(selectedEntry) &&
    state === 'ready' &&
    isCurrent(),
  );
  const activeEntry = selectedCurrent ? selectedEntry : null;
  useLayoutEffect(() => {
    if (restoreRemove.current) {
      removeButton.current?.focus();
      removeButton.current?.closest('li')?.scrollIntoView?.({ block: 'nearest' });
    }
    restoreRemove.current = false;
  }, [confirmingId]);

  useLayoutEffect(() => {
    if (!focusOutcome.current || !outcome.current) return;
    focusOutcome.current = false;
    outcome.current.focus();
  }, [episode, feedback]);

  useLayoutEffect(() => {
    if (state === 'preparing' || !(focusAfterMove || retryFocus.current)) return;
    retryFocus.current = false;
    if (document.activeElement === document.body || document.activeElement?.id === 'main-content')
      heading.current?.focus();
  }, [state, focusAfterMove]);

  useEffect(() => {
    if (!selection || selectedCurrent) return;
    setSelection(null);
    setConfirmingId(null);
  }, [selection, selectedCurrent]);

  useEffect(() => {
    if (state !== 'ready' || !subject || !page || !isCurrent() || !heading.current) return;
    const listHeading = heading.current;
    let returningId: string | undefined;
    const arriving = restoreHistoryReturnFocus(router, 'uploaded-media', listHeading, owner, (key) => {
      const entry = page.entries.find((item) => mediaIdentity(item) === key);
      returningId = entry?.id;
      return (entry && rowButtons.current.get(entry.id)) ?? listHeading;
    });
    if (!arriving || !returningId || rowButtons.current.get(returningId) !== document.activeElement) return;
    const restored = rows.get(returningId);
    if (restored && !selection && isCurrent()) {
      setSelection({ id: restored.id, identity: mediaIdentity(restored), viewKey });
    }
  }, [router, owner, subject, state, page, rows, viewKey, isCurrent, selection]);

  const choose = (entry: OwnMediaInventoryEntry) => {
    if (!isCurrent()) return;
    setConfirmingId(null);
    setSelection((current) =>
      current?.id === entry.id ? null : { id: entry.id, identity: mediaIdentity(entry), viewKey },
    );
  };

  // Selection is transient; the original command and its sender belong to this visit.
  const episodeRow = episode ? rows.get(episode.intent.mediaId) : null;
  const episodeAuthority = Boolean(
    episode &&
    !episode.retired &&
    episode.viewKey === viewKey &&
    episode.intent.viewer === subject &&
    episode.current() &&
    isCurrent() &&
    state === 'ready',
  );
  useEffect(() => {
    if (episode && !episodeAuthority) episode.retired = true;
  }, [episode, episodeAuthority]);
  const retryAdmitted = Boolean(
    episodeAuthority &&
    episodeRow &&
    episode &&
    mediaIdentity(episodeRow) === episode.identity &&
    eraseIntentFor(episodeRow, episode.intent.viewer, episode.intent.source, episode.intent.idempotencyKey),
  );

  const runErase = async (original: RemovalEpisode) => {
    const next = original.intent;
    const row = rows.get(next.mediaId);
    if (
      episodeRef.current !== original ||
      original.retired ||
      !original.current() ||
      !isCurrent() ||
      original.viewKey !== viewKey ||
      next.viewer !== subject ||
      state !== 'ready' ||
      !row ||
      mediaIdentity(row) !== original.identity ||
      !eraseIntentFor(row, next.viewer, next.source, next.idempotencyKey) ||
      pendingCommands.current.has(next.mediaId)
    )
      return;
    pendingCommands.current.add(next.mediaId);
    setBusy(true);
    let result: OwnMediaEraseResult;
    try {
      result = await original.send({ data: next });
    } catch {
      result = 'uncertain';
    } finally {
      pendingCommands.current.delete(next.mediaId);
    }
    if (episodeRef.current !== original || original.retired || !original.current() || !isCurrent()) return;
    setBusy(false);
    setFeedback({
      kind: result,
      file: result === 'acknowledged' ? fileDescription(row, locale) : (purposeText(row.purpose) ?? ''),
      short: result !== 'acknowledged' || ambiguous.has(row.id) ? shortenIdentifier(row.id, ids) : null,
    });
    if (result !== 'uncertain') {
      episodeRef.current = null;
      setEpisode(null);
      if (result === 'acknowledged') void onRefresh();
    }
  };

  const confirmErase = (entry: OwnMediaInventoryEntry) => {
    if (episodeRef.current || !isCurrent() || !selectedCurrent || !subject) return;
    const next = eraseIntentFor(entry, subject, OWN_MEDIA_SOURCE, crypto.randomUUID());
    if (!next) return;
    const original: RemovalEpisode = {
      intent: next,
      identity: mediaIdentity(entry),
      viewKey,
      current: isCurrent,
      send: onErase,
    };
    episodeRef.current = original;
    focusOutcome.current = true;
    setEpisode(original);
    setConfirmingId(null);
    setFeedback(null);
    void runErase(original);
  };

  const retryErase = () => {
    if (episode && retryAdmitted && feedback?.kind === 'uncertain' && !busy) {
      outcome.current?.focus();
      void runErase(episode);
    }
  };

  // Read the ref at activation: confirmation can precede React's next render.
  // An unresolved original command must stay mounted for its existing recovery.
  const admitPageMovement = (event: MouseEvent<HTMLAnchorElement>, target: Cursor) => {
    if (episodeRef.current || (state === 'ready' && !isCurrent())) {
      event.preventDefault();
      return;
    }
    if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey)
      onMove?.(target, event.detail === 0);
  };
  const move = (target: Cursor, label: string) => (
    <Link
      to="/library/media"
      search={target === null ? {} : { cursor: target }}
      preload={false}
      onClick={(event) => admitPageMovement(event, target)}
      aria-disabled={!!episode}
      className={buttonVariants({ variant: 'outline', className: 'ui-control aria-disabled:opacity-50' })}
    >
      {label}
    </Link>
  );

  const invalidPageState = state === 'ready' && invalidPage;
  const status = invalidPageState ? 'unavailable' : state;

  return (
    <PageContent className="@container/media mx-auto grid w-full min-w-0 max-w-5xl gap-5 px-4 py-6 [overflow-wrap:anywhere] sm:px-6">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <PageHeading ref={heading} tabIndex={-1}>
          {m.own_media_heading()}
        </PageHeading>
        {storage && (
          <Link
            to="/drive"
            search={{ view: 'storage' }}
            className={buttonVariants({ variant: 'outline' })}
            preload={false}
          >
            {m.drive_storage()}
          </Link>
        )}
      </header>

      {episode || feedback ? (
        <div
          ref={outcome}
          tabIndex={-1}
          role={feedback?.kind === 'acknowledged' ? 'status' : 'alert'}
          className="grid min-w-0 scroll-mt-24 gap-2 border-s-2 border-current ps-4 text-sm outline-offset-4"
        >
          {episode ? (
            <>
              <h2 className="font-semibold">
                {busy && episodeAuthority ? m.own_media_removing() : m.own_media_removal_uncertain()}
              </h2>
              {episodeAuthority && episodeRow ? (
                <div className="flex flex-wrap items-center gap-2">
                  {fileDescription(episodeRow, locale)}
                  <ResourceIdentifier value={episodeRow.id} peers={ids} locale={locale} />
                </div>
              ) : null}
              <p className="text-muted-foreground">{m.own_media_movement_withheld()}</p>
              {!busy && retryAdmitted ? <p>{m.own_media_removal_uncertain_detail()}</p> : null}
              {!retryAdmitted ? <p>{m.own_media_recovery_withheld()}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  className="ui-control"
                  variant="outline"
                  disabled={!episodeAuthority || !episodeRow}
                  onClick={() => {
                    if (!episodeRow || !episodeAuthority || !isCurrent()) return;
                    setSelection({ id: episodeRow.id, identity: mediaIdentity(episodeRow), viewKey });
                    rowButtons.current.get(episodeRow.id)?.focus();
                  }}
                >
                  {m.own_media_recovery_return()}
                </Button>
                <Button
                  className="ui-control"
                  variant="outline"
                  onClick={retryErase}
                  disabled={busy || !retryAdmitted || feedback?.kind !== 'uncertain'}
                >
                  {m.own_media_retry_removal()}
                </Button>
              </div>
            </>
          ) : feedback && subject && state === 'ready' ? (
            <p>
              <strong>{feedback.file}</strong>{' '}
              {feedback.short && (
                <bdi className="inline-block font-mono text-xs text-muted-foreground">{feedback.short}</bdi>
              )}
              {' · '}
              {feedback.kind === 'acknowledged' ? m.own_media_removed() : m.own_media_removal_refused()}
            </p>
          ) : null}
        </div>
      ) : null}

      {status !== 'ready' ? (
        <section className="grid gap-3" aria-live="polite">
          {status === 'unavailable' ? (
            <h2 className="text-lg font-medium">{m.own_media_unavailable_heading()}</h2>
          ) : null}
          <p className="max-w-3xl text-sm text-muted-foreground">{statusText(status)}</p>
          {status === 'unavailable' ? (
            <Button
              className="ui-control justify-self-start"
              variant="outline"
              onClick={(event) => {
                retryFocus.current = event.detail === 0;
                void onRefresh();
              }}
              disabled={!canRefresh()}
            >
              {m.own_media_retry()}
            </Button>
          ) : null}
          {status === 'invalid-cursor' ? <div>{move(null, m.own_media_restart_action())}</div> : null}
        </section>
      ) : page ? (
        <>
          {page.entries.length === 0 ? (
            page.nextCursor === null && cursor !== null ? (
              <p role="status">{m.own_media_page_end()}</p>
            ) : page.nextCursor === null ? (
              <section className="grid gap-2">
                <h2 className="text-lg font-medium">{m.own_media_empty_heading()}</h2>
                <p className="text-sm text-muted-foreground">{m.own_media_empty_body()}</p>
              </section>
            ) : (
              <section className="grid gap-2">
                <h2 className="text-lg font-medium">{m.own_media_sparse_heading()}</h2>
                <p className="text-sm text-muted-foreground">{m.own_media_sparse_body()}</p>
              </section>
            )
          ) : (
            <ul className="divide-y divide-border border-y border-border" aria-label={m.own_media_heading()}>
              {page.entries.map((entry, index) => {
                const detailsId = `${group}-media-${index}`;
                const expanded = activeEntry?.id === entry.id;
                const claimed = dateText(entry.claimedAt, locale);
                const created = dateText(entry.createdAt, locale);
                const declaredSize = sizeText(entry.declaredByteCount, locale);
                const actualSize = sizeText(entry.actualByteCount, locale);
                const destinations = advisedMediaDestinations(entry);
                const preview = confirmingId === entry.id ? previewHref(destinations) : undefined;
                const Icon = fileIcon(entry.purpose);
                const short = ambiguous.has(entry.id) ? shortenIdentifier(entry.id, ids) : null;
                const unavailable = entry.collectionPending || entry.takenDown;
                const processingKnowledge =
                  entry.purpose === 'knowledge-image' && entry.state === 'uploaded' && !unavailable;
                const linked = !unavailable && entry.container;
                const usage = linked ? containerText(linked.kind) : null;
                const linkProps = {
                  className:
                    'inline-flex min-h-10 items-center gap-1 max-w-full text-sm font-medium text-destination hover:text-foreground aria-disabled:opacity-50',
                  preload: false as const,
                  'aria-label': usage + ' · ' + (short ?? fileDescription(entry, locale)),
                  'aria-disabled': !!episode,
                  onClick: (event: MouseEvent<HTMLAnchorElement>) => {
                    if (!subject || episodeRef.current || !isCurrent()) {
                      event.preventDefault();
                      return;
                    }
                    rememberHistoryReturnFocus(router, 'uploaded-media', event, owner, {
                      link: event.currentTarget,
                      key: mediaIdentity(entry),
                    });
                  },
                };
                return (
                  <li key={entry.id} className="min-w-0 scroll-my-20 py-1">
                    <h2 className="min-w-0">
                      <Button
                        ref={(node) => {
                          if (node) rowButtons.current.set(entry.id, node);
                          else rowButtons.current.delete(entry.id);
                        }}
                        type="button"
                        variant="ghost"
                        className="ui-control h-auto w-full min-w-0 justify-start gap-2 rounded-lg px-1 py-2 text-start whitespace-normal aria-expanded:bg-muted"
                        aria-expanded={expanded}
                        aria-controls={expanded ? detailsId : undefined}
                        onClick={() => choose(entry)}
                      >
                        <span className="hidden size-8 shrink-0 @min-[20rem]/media:flex items-center justify-center rounded-lg bg-accent text-accent-foreground">
                          <Icon aria-hidden="true" className="size-5" />
                        </span>
                        <span className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1 @min-[42rem]/media:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
                          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 @min-[42rem]/media:grid">
                            <span className="text-base font-semibold">{purposeText(entry.purpose)}</span>
                            {short && (
                              <bdi className="font-mono text-xs font-normal text-muted-foreground">{short}</bdi>
                            )}
                          </span>
                          <span className="flex items-center gap-1.5 text-sm">
                            <span aria-hidden="true" className={stateDot(entry.state)} />
                            {stateText(entry.state)}
                          </span>
                          <span className="flex min-w-0 flex-wrap gap-x-2 text-sm font-normal text-muted-foreground tabular-nums @min-[42rem]/media:grid">
                            {created ? (
                              <time dateTime={entry.createdAt} title={m.own_media_created({ date: created })}>
                                {dateText(entry.createdAt, locale, true)}
                              </time>
                            ) : null}
                            {actualSize || declaredSize ? <span>{actualSize ?? declaredSize}</span> : null}
                          </span>
                        </span>
                        <ChevronDownIcon aria-hidden="true" className={expanded ? 'rotate-180' : undefined} />
                      </Button>
                    </h2>
                    {linked ? (
                      <div className="min-w-0 px-1 text-sm @min-[20rem]/media:ps-12">
                        {linked.kind === 'thread' ? (
                          <Link {...linkProps} to="/threads/$id" params={{ id: linked.id }}>
                            {usage} <ArrowUpRightIcon className="size-4" aria-hidden="true" />
                          </Link>
                        ) : linked.kind === 'realm' ? (
                          <Link {...linkProps} to="/realms/$id" params={{ id: linked.id }}>
                            {usage} <ArrowUpRightIcon className="size-4" aria-hidden="true" />
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">{usage}</span>
                        )}
                      </div>
                    ) : null}
                    {expanded ? (
                      <div id={detailsId} className="grid min-w-0 gap-3 px-1 py-3 text-sm @min-[42rem]/media:ps-12">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                          <ResourceIdentifier value={entry.id} peers={ids} locale={locale} />
                          {entry.actualMediaType || entry.declaredMediaType ? (
                            <span className="min-w-0">
                              {m.own_media_file_kind({ kind: entry.actualMediaType ?? entry.declaredMediaType! })}
                            </span>
                          ) : null}
                          {actualSize && entry.actualByteCount !== entry.declaredByteCount ? (
                            <span>{m.own_media_actual_size({ size: actualSize })}</span>
                          ) : null}
                          {actualSize && declaredSize && entry.actualByteCount !== entry.declaredByteCount ? (
                            <span>{m.own_media_declared_size({ size: declaredSize })}</span>
                          ) : null}
                          {declaredSize && !actualSize ? (
                            <span>{m.own_media_declared_size({ size: declaredSize })}</span>
                          ) : null}
                          {created ? <span>{m.own_media_created({ date: created })}</span> : null}
                          {claimed ? <span>{m.own_media_claimed({ date: claimed })}</span> : null}
                        </div>
                        {!linked && !processingKnowledge ? (
                          <p className="text-muted-foreground">
                            {unavailable ? m.own_media_container_unavailable() : m.own_media_container_withheld()}
                          </p>
                        ) : null}
                        {destinations.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {destinations.map(({ variant, href }) => (
                              <a
                                key={variant}
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={buttonVariants({
                                  variant: 'outline',
                                  size: 'sm',
                                  className: 'ui-control-sm',
                                })}
                                onClick={(event) => {
                                  if (!isCurrent() || !activeEntry || activeEntry.id !== entry.id)
                                    event.preventDefault();
                                }}
                              >
                                {variant === 'original'
                                  ? m.own_media_open_original()
                                  : m.own_media_open_variant({ variant: variantLabel(variant, locale) })}
                              </a>
                            ))}
                          </div>
                        ) : null}
                        {entry.state === 'reserved' ? (
                          <p className="text-sm text-muted-foreground">{m.own_media_reserved_note()}</p>
                        ) : null}
                        {processingKnowledge ? (
                          <KnowledgeUploadGuidance canRetry={entry.actions.resume?.mode === 'processing'} />
                        ) : entry.state === 'uploaded' ? (
                          <p className="text-sm text-muted-foreground">{m.own_media_processing_note()}</p>
                        ) : null}
                        {entry.state === 'available' && !linked ? (
                          <p className="text-sm text-muted-foreground">{m.own_media_available_note()}</p>
                        ) : null}
                        {entry.state === 'rejected' ? (
                          <p className="text-sm text-muted-foreground">{m.own_media_rejected_note()}</p>
                        ) : null}
                        {entry.state === 'erased' ? (
                          <p className="text-sm text-muted-foreground">{m.own_media_erased_note()}</p>
                        ) : null}
                        {entry.actions.resume && !processingKnowledge ? (
                          <p className="text-sm text-muted-foreground">{m.own_media_resume_note()}</p>
                        ) : null}
                        {entry.actions.retry ? (
                          <p className="text-sm text-muted-foreground">{m.own_media_retry_note()}</p>
                        ) : null}
                        {entry.actions.read === null && entry.state === 'available' ? (
                          <p className="text-sm text-muted-foreground">{m.own_media_no_read()}</p>
                        ) : null}
                        {entry.actions.remove?.operationId === 'media.delete' &&
                        entry.state !== 'erased' &&
                        !entry.collectionPending ? (
                          confirmingId === entry.id ? (
                            <RemovalConfirmation
                              key={preview}
                              entry={entry}
                              locale={locale}
                              short={short}
                              preview={preview}
                              isCurrent={() => !episode && isCurrent()}
                              busy={busy}
                              onCancel={() => {
                                restoreRemove.current = true;
                                setConfirmingId(null);
                              }}
                              onConfirm={() => confirmErase(entry)}
                            />
                          ) : (
                            <Button
                              ref={removeButton}
                              variant="outline"
                              className="ui-control justify-self-start text-destructive"
                              onClick={() => setConfirmingId(entry.id)}
                              disabled={!isCurrent() || !selectedCurrent || !!episode}
                            >
                              {m.own_media_remove()}
                            </Button>
                          )
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {cursor !== null || page.nextCursor !== null ? (
            <div
              onClickCapture={(event) => {
                if (episodeRef.current || !isCurrent()) event.preventDefault();
              }}
            >
              <VisitedPageNavigation
                current={cursor ?? undefined}
                offered={page.nextCursor}
                section={m.own_media_heading()}
                trail={trail}
                busy={!!episode}
                href={(target) =>
                  router.buildLocation({ to: '/library/media', search: target ? { cursor: target } : {} }).publicHref
                }
                onMove={({ href, keyboard }, target) => {
                  if (episodeRef.current || !isCurrent()) return;
                  onMove?.(target ?? null, keyboard);
                  void router.navigate({ href });
                }}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </PageContent>
  );
}
