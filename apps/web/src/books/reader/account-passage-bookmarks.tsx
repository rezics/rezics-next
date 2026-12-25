import { PassageBookmarkRow } from './passage-bookmark-row';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Bookmark } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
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
  chapter,
  title,
  viewer,
  locale,
  isCurrent,
  position,
  reopen,
  transport = nativePassageBookmarks,
}: {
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
  const [passage, setPassage] = useState('');
  const [savedName, setSavedName] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [retryIntent, setRetryIntent] = useState<Intent | null>(null);
  const [feedback, setFeedback] = useState<'unavailable' | 'limit' | 'position' | 'missing' | 'unconfirmed' | null>(
    null,
  );
  const active = useRef(false);
  const running = useRef<AbortController | null>(null);
  const resolving = useRef<AbortController | null>(null);
  const options = { locale };
  const controls = useRef<HTMLDetailsElement>(null);

  useLayoutEffect(() => {
    setPassage('');
    setSavedName('');
    active.current = true;
    setObservation(null);
    setName('');
    setBusy(false);
    setRetryIntent(null);
    setFeedback(null);
    return () => {
      active.current = false;
      running.current?.abort();
      running.current = null;
      resolving.current = null;
    };
  }, [isCurrent, viewer, locale, transport]);

  async function request(intent?: Intent) {
    if (!active.current || !isCurrent() || running.current) return;
    if (navigator.onLine === false) {
      setObservation(null);
      setRetryIntent(intent ?? null);
      setFeedback('unavailable');
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    const ownsRequest = () => active.current && isCurrent() && running.current === controller;
    const data = { viewer, locale, chapter };
    const signal = controller.signal;
    setSavedName('');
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
          const saved = result.observation.rows.some(
            (row) => row.name === name && row.address.documentPosition.blockId === position.blockId,
          );
          if (saved) {
            setName('');
            setSavedName(name);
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
    const captured = position.bookmark();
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
    setSavedName('');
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

  function list(rows: { id: string; name: string; address?: PassageBookmarkAddress }[]) {
    return (
      <ul className="min-w-0 divide-y">
        {rows.map(({ id, name, address }) => (
          <PassageBookmarkRow
            key={id}
            name={name}
            locale={locale}
            busy={busy}
            elsewhere={!address}
            open={() => void open(id, address)}
            remove={() => change({ kind: 'remove', id })}
          />
        ))}
      </ul>
    );
  }

  const elsewhere = observation?.elsewhere.length ? (
    <section className="min-w-0">
      <h3 className="text-sm font-medium">{m.arc_passage_elsewhere({}, options)}</h3>
      {list(observation.elsewhere)}
    </section>
  ) : null;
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
    <NativeDisclosure
      ref={controls}
      data-bookmarks=""
      data-reading-pending={!!(name || retryIntent)}
      className="max-w-full bg-background open:basis-full [&>summary]:px-1 [&>summary]:no-underline"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;

        setPassage(event.currentTarget.open ? position.passageText() : '');
        if (event.currentTarget.open && !retryIntent) void request();
        if (!event.currentTarget.open) resolving.current?.abort();
      }}
      label={
        <span className="flex min-w-0 items-center gap-2">
          <Bookmark aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0">{m.book_reader_bookmarks({}, options)}</span>
          <bdi
            className="hidden min-w-0 truncate font-normal text-muted-foreground group-open/disclosure:block"
            title={title}
          >
            {title}
          </bdi>
        </span>
      }
    >
      <div aria-busy={busy} className="grid min-w-0 grid-cols-1 gap-2">
        {observation ? (
          <>
            {!observation.rows.length ? elsewhere : null}
            <p className="text-sm text-muted-foreground">{m.rw_reader_account_scope({}, options)}</p>
            {passage && (
              <bdi data-slot="bookmark-passage" className="border-s-2 ps-2 font-serif leading-snug">
                {passage}
              </bdi>
            )}
            <form className="flex flex-wrap items-end gap-2" onSubmit={save}>
              <label className="grid min-w-0 flex-[1_1_12rem] gap-1 text-sm">
                {m.book_reader_bookmarks_name({}, options)}
                <Input
                  readOnly={busy}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setSavedName('');
                  }}
                  maxLength={passageBookmarkNameLimit}
                />
              </label>
              <Button type="submit" size="sm" className="ui-control-sm py-1" disabled={busy || !name.trim()}>
                {m.book_reader_bookmarks_save({}, options)}
              </Button>
            </form>
            {savedName && (
              <p role="status" className="text-sm font-medium">
                {m.book_reader_bookmark_saved({ name: savedName }, options)}
              </p>
            )}
            {observation.rows.length ? list(observation.rows) : null}
            {observation.rows.length ? elsewhere : null}
            {!observation.rows.length && !observation.elsewhere.length ? (
              <p className="text-sm text-muted-foreground">{m.book_reader_bookmarks_empty({}, options)}</p>
            ) : null}
          </>
        ) : null}
        {busy ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.candidate_loading({}, options)}
          </p>
        ) : null}
        {message ? (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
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
    </NativeDisclosure>
  );
}
