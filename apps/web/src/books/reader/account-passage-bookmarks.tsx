import { ChapterChangeAction } from './chapter-change-action';
import type { BookReaderNavigation } from './reader-state';
import type { BookChapterPage } from './source';
import { BookmarkPassage, usePassageDraft } from './passage-bookmark-draft';
import { revealReadingTool } from './reader-workspace';
import { PassageBookmarkRow } from './passage-bookmark-row';
import { useBookmarkSource } from './checkpoint-group';
import { createPortal } from 'react-dom';
import { useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  readAccountPassageBookmarks,
  resolveAccountPassageBookmark,
  writeAccountPassageBookmark,
  type PassageBookmarkCommand,
  type PassageBookmarkRead,
} from './native-passage-bookmarks';
import type { ReaderPassagePosition } from './checkpoint-position';
import {
  passageBookmarkNameLimit,
  samePassageChapter,
  type PassageBookmarkAddress,
  type PassageBookmarkChapter,
} from './passage-bookmarks';

type Ready = Extract<PassageBookmarkRead, { state: 'ready' }>;
type Intent = { command: PassageBookmarkCommand; name: string; key: string; csrfToken: string };

type PassageBookmarkRequest = {
  data: { chapter: PassageBookmarkChapter; viewer: string; locale: Locale };
  signal: AbortSignal;
};

export type PassageBookmarkTransport = {
  read: (request: PassageBookmarkRequest) => Promise<PassageBookmarkRead>;
  resolve: (request: {
    data: PassageBookmarkRequest['data'] & { id: string };
    headers: { 'X-CSRF-Token': string };
    signal: AbortSignal;
  }) => ReturnType<typeof resolveAccountPassageBookmark>;
  write: (request: {
    data: PassageBookmarkRequest['data'] & { command: PassageBookmarkCommand; key: string };
    headers: { 'X-CSRF-Token': string };
    signal: AbortSignal;
  }) => ReturnType<typeof writeAccountPassageBookmark>;
};

const nativePassageBookmarks: PassageBookmarkTransport = {
  read: readAccountPassageBookmarks,
  resolve: resolveAccountPassageBookmark,
  write: writeAccountPassageBookmark,
};

/** The account list is deliberately opened, authorized and mutated independently of device storage. */
export function AccountPassageBookmarks({
  page,
  openChapter,
  chapter,
  title,
  viewer,
  locale,
  isCurrent,
  position,
  reopen,
  transport = nativePassageBookmarks,
}: {
  page?: BookChapterPage;
  openChapter?: BookReaderNavigation;
  chapter: PassageBookmarkChapter;
  title: string;
  viewer: string;
  locale: Locale;
  isCurrent: () => boolean;
  position: ReaderPassagePosition;
  reopen: (address: PassageBookmarkAddress) => void;
  transport?: PassageBookmarkTransport;
}) {
  const [observation, setObservation] = useState<Ready | null>(null);
  const draft = usePassageDraft(position);
  const { name, setName, reset } = draft;
  const [savedId, setSavedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [retryIntent, setRetryIntent] = useState<Intent | null>(null);
  const [feedback, setFeedback] = useState<'unavailable' | 'limit' | 'position' | 'missing' | 'unconfirmed' | null>(
    null,
  );
  const active = useRef(false);
  const running = useRef<AbortController | null>(null);
  const resolving = useRef<AbortController | null>(null);
  const options = { locale };
  const {
    controls,
    open: expanded,
    filter,
    list,
    editor,
  } = useBookmarkSource('account', busy ? 'busy' : observation ? 'ready' : 'unavailable');

  useLayoutEffect(() => {
    reset();
    setSavedId('');
    active.current = true;
    setObservation(null);
    setBusy(false);
    setRetryIntent(null);
    setFeedback(null);
    return () => {
      active.current = false;
      running.current?.abort();
      running.current = null;
      resolving.current = null;
    };
  }, [isCurrent, viewer, locale, transport, reset]);

  const toggle = useEffectEvent((open: boolean) => {
    draft.toggle(open);
    if (open && !retryIntent) void request();
    if (!open) resolving.current?.abort();
  });
  useLayoutEffect(() => {
    toggle(expanded);
  }, [expanded, viewer, locale, isCurrent, transport]);

  async function request(intent?: Intent) {
    if (!active.current || !isCurrent() || running.current) return;
    // The browser can report offline while the signed-in Book is reachable. Let the request decide.
    const controller = new AbortController();
    running.current = controller;
    const ownsRequest = () => active.current && isCurrent() && running.current === controller;
    const data = { viewer, locale, chapter };
    const signal = controller.signal;
    setSavedId('');
    setBusy(true);
    setFeedback(null);
    try {
      if (!intent) {
        setObservation(null);
        const result = await transport.read({ data, signal });
        if (!ownsRequest()) return;
        setObservation(result.state === 'ready' ? result : null);
        if (result.state !== 'ready') setFeedback('unavailable');
        return;
      }
      const result = await transport.write({
        data: { ...data, command: intent.command, key: intent.key },
        headers: { 'X-CSRF-Token': intent.csrfToken },
        signal,
      });
      if (!ownsRequest()) return;
      if ('observation' in result) {
        setObservation(result.observation);
        setRetryIntent(null);
        if (result.state === 'limit') setFeedback('limit');
        else if (intent.command.kind === 'save') {
          // An idempotent replay or duplicate can succeed without retaining this name.
          const { name, position } = intent.command;
          const saved = result.observation.rows.find(
            (row) => row.name === name && row.address.documentPosition.blockId === position.blockId,
          );
          if (saved) {
            setName('');
            setSavedId(saved.id);
          } else setFeedback('unconfirmed');
        }
      } else {
        setObservation(null);
        setRetryIntent(result.state === 'uncertain' ? intent : null);
        setFeedback('unavailable');
      }
    } catch {
      if (ownsRequest()) {
        setObservation(null);
        setRetryIntent(intent ?? null);
        setFeedback('unavailable');
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
        if (active.current && isCurrent()) setBusy(false);
      }
    }
  }

  function change(command: PassageBookmarkCommand) {
    if (!observation || retryIntent || !isCurrent()) return;
    const target =
      command.kind === 'save'
        ? command.name
        : [...observation.rows, ...observation.elsewhere].find((row) => row.id === command.id)?.name;
    if (!target) return;
    void request({ command, name: target, key: crypto.randomUUID(), csrfToken: observation.csrfToken });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!observation || !name.trim() || !isCurrent()) return;
    const captured = draft.target;
    if (!captured || !position.hasAnchor(captured)) {
      setFeedback('position');
      return;
    }
    change({ kind: 'save', name: name.trim(), position: { blockId: captured.blockId, offset: 0 } });
  }

  function showPosition(address: PassageBookmarkAddress) {
    if (!isCurrent()) return;
    if (!position.reveal(address.documentPosition, controls.current, { focus: true })) setFeedback('position');
    else setFeedback(null);
  }

  async function open(id: string, expected?: PassageBookmarkAddress) {
    if (!observation || !active.current || !isCurrent() || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    resolving.current = controller;
    const current = () => active.current && isCurrent() && running.current === controller && !controller.signal.aborted;
    const cancel = () => controller.abort();
    window.addEventListener('blur', cancel);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('focusin', cancel);
    setSavedId('');
    setBusy(true);
    setFeedback(null);
    try {
      if (expected) {
        // Refresh this chapter's positions and access together before moving within the mounted body.
        const latest = await transport.read({ data: { viewer, locale, chapter }, signal: controller.signal });
        if (!current() || !controls.current?.open) return;
        if (latest.state !== 'ready') {
          setObservation(null);
          return setFeedback('unavailable');
        }
        setObservation(latest);
        const saved = latest.rows.find((row) => row.id === id);
        if (!saved) return setFeedback(latest.elsewhere.some((row) => row.id === id) ? 'missing' : 'position');
        if (
          !samePassageChapter(saved.address, chapter) ||
          !samePassageChapter(saved.address, expected) ||
          saved.address.documentPosition.blockId !== expected.documentPosition.blockId
        )
          return setFeedback('position');
        return showPosition(saved.address);
      }
      const result = await transport.resolve({
        data: { viewer, locale, chapter, id },
        headers: { 'X-CSRF-Token': observation.csrfToken },
        signal: controller.signal,
      });
      if (!current() || !controls.current?.open) return;
      if (result.state === 'withheld') return setFeedback('missing');
      if (
        result.state !== 'ready' ||
        result.address.catalogueId !== chapter.catalogueId ||
        result.address.publicationRevisionId !== chapter.publicationRevisionId
      ) {
        setObservation(null);
        return setFeedback('unavailable');
      }
      if (samePassageChapter(result.address, chapter)) showPosition(result.address);
      else reopen(result.address);
    } catch {
      if (current()) {
        setObservation(null);
        setFeedback('unavailable');
      }
    } finally {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', cancel);
      if (running.current === controller) {
        running.current = null;
        resolving.current = null;
        if (active.current && isCurrent()) setBusy(false);
      }
    }
  }

  function rows(items: { id: string; name: string; address?: PassageBookmarkAddress }[]) {
    return items.map(({ id, name, address }) => (
      <PassageBookmarkRow
        key={id}
        source="account"
        heading={title}
        passage={address ? { position, target: address.documentPosition } : undefined}
        saved={savedId === id}
        name={name}
        locale={locale}
        busy={busy}
        elsewhere={!address}
        changes={
          address &&
          page &&
          openChapter &&
          !busy &&
          !retryIntent && (
            <ChapterChangeAction
              page={page}
              chapter={chapter}
              locale={locale}
              viewer={{ kind: 'session', subject: viewer }}
              navigate={openChapter}
              current={isCurrent}
              boundary={{ kind: 'bookmark', id, expectedBlockId: address.documentPosition.blockId }}
            />
          )
        }
        open={() => void open(id, address)}
        remove={() => change({ kind: 'remove', id })}
      />
    ));
  }

  const message =
    feedback === 'missing'
      ? m.arc_passage_unavailable({}, options)
      : feedback === 'position'
        ? m.book_reader_bookmarks_position_unavailable({}, options)
        : feedback === 'limit'
          ? m.book_reader_bookmarks_limit({}, options)
          : feedback === 'unavailable'
            ? retryIntent
              ? m.book_reader_bookmark_uncertain({ name: retryIntent.name }, options)
              : m.feed_action_unavailable({}, options)
            : feedback === 'unconfirmed'
              ? m.book_reader_bookmark_unconfirmed({}, options)
              : null;

  return (
    <div
      data-bookmarks="account"
      data-reading-pending={!!(name || retryIntent)}
      aria-busy={busy}
      className="grid min-w-0 grid-cols-1 gap-2"
    >
      {expanded &&
        observation &&
        list &&
        filter !== 'device' &&
        createPortal(
          <>
            {rows(observation.rows)}
            {rows(observation.elsewhere)}
          </>,
          list,
        )}
      {editor === 'account' && observation ? (
        <>
          <bdi className="min-w-0 truncate text-sm font-medium" title={title}>
            {title}
          </bdi>
          <p className="text-sm text-muted-foreground">{m.rw_reader_account_scope({}, options)}</p>
          <BookmarkPassage draft={draft} locale={locale} busy={busy} />
          <form
            className="flex flex-wrap items-end gap-2"
            onFocus={(event) => revealReadingTool(event.currentTarget)}
            onSubmit={save}
          >
            <label className="grid min-w-0 flex-[1_1_12rem] gap-1 text-sm">
              {m.book_reader_bookmarks_name({}, options)}
              <Input
                readOnly={busy}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setSavedId('');
                }}
                maxLength={passageBookmarkNameLimit}
              />
            </label>
            <Button
              type="submit"
              size="sm"
              className="ui-control-sm py-1"
              disabled={busy || !name.trim() || !draft.target}
            >
              {m.book_reader_bookmarks_save({}, options)}
            </Button>
          </form>
        </>
      ) : null}
      {busy ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.candidate_loading({}, options)}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="py-1 text-sm text-muted-foreground">
          <span className="font-medium">{m.book_reader_bookmarks_account({}, options)}</span> · <span>{message}</span>
        </p>
      ) : null}
      {!busy && !observation && feedback === 'unavailable' ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="ui-control-sm w-fit"
          onClick={(event) => {
            if (event.detail === 0) controls.current?.querySelector('summary')?.focus();
            void request(retryIntent ?? undefined);
          }}
        >
          {retryIntent?.command.kind === 'save'
            ? m.book_reader_checkpoint_retry_save({}, options)
            : retryIntent
              ? m.book_reader_bookmarks_remove({ name: retryIntent.name }, options)
              : m.library_follow_retry({}, options)}
        </Button>
      ) : null}
    </div>
  );
}
