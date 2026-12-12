import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Bookmark, ChevronDown, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  readAccountPassageBookmarks,
  writeAccountPassageBookmark,
  type PassageBookmarkCommand,
  type PassageBookmarkRead,
} from './native-passage-bookmarks';
import type { CheckpointPosition } from './checkpoint-position';
import { passageBookmarkNameLimit, type PassageBookmarkChapter, type PassageBookmark } from './passage-bookmarks';

type Ready = Extract<PassageBookmarkRead, { state: 'ready' }>;
type Intent = { command: PassageBookmarkCommand; key: string; csrfToken: string };

type PassageBookmarkRequest = {
  data: { chapter: PassageBookmarkChapter; viewer: string; locale: Locale };
  signal: AbortSignal;
};

export type PassageBookmarkTransport = {
  read: (request: PassageBookmarkRequest) => Promise<PassageBookmarkRead>;
  write: (request: {
    data: PassageBookmarkRequest['data'] & { command: PassageBookmarkCommand; key: string };
    headers: { 'X-CSRF-Token': string };
    signal: AbortSignal;
  }) => ReturnType<typeof writeAccountPassageBookmark>;
};

const nativePassageBookmarks: PassageBookmarkTransport = {
  read: readAccountPassageBookmarks,
  write: writeAccountPassageBookmark,
};

/** The account list is deliberately opened, authorized and mutated independently of device storage. */
export function AccountPassageBookmarks({
  chapter,
  viewer,
  locale,
  isCurrent,
  position,
  transport = nativePassageBookmarks,
}: {
  chapter: PassageBookmarkChapter;
  viewer: string;
  locale: Locale;
  isCurrent: () => boolean;
  position: CheckpointPosition;
  transport?: PassageBookmarkTransport;
}) {
  const [observation, setObservation] = useState<Ready | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [retryIntent, setRetryIntent] = useState<Intent | null>(null);
  const [feedback, setFeedback] = useState<'unavailable' | 'limit' | 'position' | null>(null);
  const active = useRef(false);
  const running = useRef<AbortController | null>(null);
  const options = { locale };
  const controls = useRef<HTMLDetailsElement>(null);

  useLayoutEffect(() => {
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
        else if (intent.command.kind === 'save') setName('');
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
    void request({ command, key: crypto.randomUUID(), csrfToken: observation.csrfToken });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!observation || !name.trim() || !isCurrent()) return;
    const captured = position.capture(controls.current);
    if (!captured || !position.hasAnchor(captured)) {
      setFeedback('position');
      return;
    }
    change({ kind: 'save', name: name.trim(), position: { blockId: captured.blockId, offset: 0 } });
  }

  function open(bookmark: PassageBookmark) {
    if (!isCurrent()) return;
    if (!position.reveal(bookmark.address.documentPosition, controls.current, { focus: true })) setFeedback('position');
    else setFeedback(null);
  }

  const message =
    feedback === 'position'
      ? m.book_reader_bookmarks_position_unavailable({}, options)
      : feedback === 'limit'
        ? m.book_reader_bookmarks_limit({}, options)
        : feedback === 'unavailable'
          ? m.feed_action_unavailable({}, options)
          : null;

  return (
    <NativeDisclosure
      ref={controls}
      className="max-w-full bg-background open:basis-full [&>summary]:px-1 [&>summary]:no-underline"
      onToggle={(event) => {
        if (event.currentTarget.open && !retryIntent) void request();
      }}
      label={
        <span className="flex min-w-0 items-center gap-2">
          <Bookmark aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0">{m.book_reader_bookmarks({}, options)}</span>
          <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 group-open/disclosure:rotate-180" />
        </span>
      }
    >
      <div aria-busy={busy} className="grid min-w-0 gap-2">
        {observation ? (
          <>
            <p className="text-sm text-muted-foreground">{m.rw_reader_account_scope({}, options)}</p>
            <form className="flex flex-wrap items-end gap-2" onSubmit={save}>
              <label className="grid min-w-0 flex-[1_1_12rem] gap-1 text-sm">
                {m.book_reader_bookmarks_name({}, options)}
                <Input
                  className="min-h-11 sm:min-h-9"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={passageBookmarkNameLimit}
                />
              </label>
              <Button
                type="submit"
                size="sm"
                className="h-auto min-h-11 max-w-full py-1 whitespace-normal wrap-anywhere sm:min-h-8"
                disabled={busy || !name.trim()}
              >
                {m.book_reader_bookmarks_save({}, options)}
              </Button>
            </form>
            {observation.rows.length ? (
              <ul className="min-w-0 divide-y">
                {observation.rows.map((bookmark) => (
                  <li key={bookmark.id} className="flex min-w-0 items-center justify-between gap-2 py-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto min-h-11 min-w-0 flex-wrap justify-start whitespace-normal wrap-anywhere text-start sm:min-h-8"
                      disabled={busy}
                      onClick={() => open(bookmark)}
                    >
                      <bdi>{bookmark.name}</bdi>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0 sm:size-9"
                      aria-label={m.book_reader_bookmarks_remove({ name: bookmark.name }, options)}
                      disabled={busy}
                      onClick={() => change({ kind: 'remove', id: bookmark.id })}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{m.book_reader_bookmarks_empty({}, options)}</p>
            )}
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
            className="w-fit"
            onClick={() => void request(retryIntent ?? undefined)}
          >
            {retryIntent ? m.access_retry_operation({}, options) : m.library_follow_retry({}, options)}
          </Button>
        ) : null}
      </div>
    </NativeDisclosure>
  );
}
