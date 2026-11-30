import { Bookmark, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { matchesCheckpointChapter, type CheckpointPosition } from './checkpoint-position';
import {
  devicePassageBookmarks,
  type DevicePassageBookmark,
  type DevicePassageChange,
} from './device-passage-bookmarks';
import {
  passageBookmarkNameLimit,
  type PassageBookmarkAddress,
  type PassageBookmarkChapter,
} from './passage-bookmarks';
import type { BookChapterPage } from './source';

export function DevicePassageBookmarks({
  chapter,
  page,
  viewer,
  locale,
  isCurrent,
  position,
  reopen,
  takeReopen,
}: {
  chapter: PassageBookmarkChapter;
  page: BookChapterPage;
  viewer: string;
  locale: Locale;
  isCurrent: () => boolean;
  position: CheckpointPosition;
  reopen: (address: PassageBookmarkAddress) => void;
  takeReopen: () => PassageBookmarkAddress | undefined;
}) {
  const [rows, setRows] = useState<DevicePassageBookmark[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<'unavailable' | 'limit' | 'position' | null>(null);
  const controls = useRef<HTMLDetailsElement>(null);
  const request = useRef<AbortController | null>(null);
  const options = { locale };

  useLayoutEffect(() => {
    setRows([]);
    setName('');
    setBusy(false);
    setFeedback(null);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [isCurrent, viewer]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!isCurrent()) return;
      const address = takeReopen();
      if (address && !position.reveal(address.documentPosition, controls.current, { focus: true }))
        setFeedback('position');
    });
    return () => cancelAnimationFrame(frame);
  }, [isCurrent, position, takeReopen]);

  async function access(change?: DevicePassageChange) {
    if (!isCurrent() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFeedback(null);
    const result = await devicePassageBookmarks(viewer, chapter.catalogueId, controller.signal, change);
    if (request.current === controller) request.current = null;
    if (controller.signal.aborted || !isCurrent()) return;
    setBusy(false);
    if (result.state === 'unavailable') {
      setRows([]);
      setFeedback('unavailable');
      return;
    }
    setRows(result.rows);
    if (result.state === 'limit') setFeedback('limit');
    else if (change?.kind === 'save') setName('');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !isCurrent()) return;
    const captured = position.capture(controls.current);
    if (!captured || !position.hasAnchor(captured)) {
      setFeedback('position');
      return;
    }
    void access({
      kind: 'save',
      name,
      address: { ...chapter, documentPosition: { blockId: captured.blockId, offset: 0 } },
    });
  }

  function open(address: PassageBookmarkAddress) {
    if (!isCurrent()) return;
    if (!matchesCheckpointChapter(address, page)) {
      reopen(address);
      return;
    }
    if (controls.current) controls.current.open = false;
    if (!position.reveal(address.documentPosition, controls.current, { focus: true })) setFeedback('position');
  }

  const message =
    feedback === 'limit'
      ? m.book_reader_bookmarks_limit({}, options)
      : feedback === 'position'
        ? m.book_reader_bookmarks_position_unavailable({}, options)
        : feedback === 'unavailable'
          ? m.book_reader_bookmarks_storage_unavailable({}, options)
          : null;
  return (
    <>
      <details
        ref={controls}
        className="min-w-0 rounded-md border bg-background px-3 py-1"
        onToggle={(event) => {
          if (event.currentTarget.open) void access();
        }}
      >
        <summary className="flex min-h-8 w-fit cursor-pointer items-center gap-2 rounded-sm text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
          <Bookmark aria-hidden="true" className="size-4 shrink-0" />
          {m.book_reader_bookmarks_device_only({}, options)}
        </summary>
        <div aria-busy={busy} className="grid max-h-48 min-w-0 gap-2 overflow-y-auto py-2">
          <form className="flex flex-wrap items-end gap-2" onSubmit={save}>
            <label className="grid min-w-0 flex-1 gap-1 text-sm">
              {m.book_reader_bookmarks_name({}, options)}
              <Input
                value={name}
                maxLength={passageBookmarkNameLimit}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <Button type="submit" size="sm" disabled={busy || !name.trim()}>
              {m.book_reader_bookmarks_save({}, options)}
            </Button>
          </form>
          {rows.length ? (
            <ul className="min-w-0 divide-y">
              {rows.map(({ id, address, name }) => (
                <li key={id} className="flex min-w-0 items-center justify-between gap-2 py-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-auto min-w-0 justify-start whitespace-normal break-all text-start"
                    disabled={busy}
                    onClick={() => open(address)}
                  >
                    <bdi>{name}</bdi>
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="shrink-0"
                    disabled={busy}
                    aria-label={m.book_reader_bookmarks_remove({ name }, options)}
                    onClick={() => void access({ kind: 'remove', id })}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : !busy && !message ? (
            <p className="text-sm text-muted-foreground">{m.book_reader_bookmarks_empty({}, options)}</p>
          ) : null}
        </div>
      </details>
      {message && (
        <p role="status" className="bg-background text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </>
  );
}
