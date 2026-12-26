import { PassageBookmarkRow } from './passage-bookmark-row';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { MonitorSmartphone } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { quotationLengthLimit, type QuotationMatch } from '../../knowledge/quotation-location';
import type { ReaderPassagePosition } from './checkpoint-position';
import { revealPassage } from './passage-destination';
import {
  devicePassageBookmarks,
  sameDevicePassage,
  type DevicePassageAddress,
  type DevicePassageBookmark,
  type DevicePassageChange,
} from './device-passage-bookmarks';
import { passageBookmarkNameLimit, samePassageChapter, type PassageBookmarkChapter } from './passage-bookmarks';
import type { BookChapterPage } from './source';

type DeviceAction =
  | DevicePassageChange
  | { kind: 'open'; row: DevicePassageBookmark }
  | (() => Promise<DevicePassageChange | null | undefined>);

const bookmarkActionClassName = 'ui-control-sm py-1 text-start';

export function DevicePassageBookmarks({
  chapter,
  page,
  viewer,
  locale,
  isCurrent,
  position,
  reopen,
}: {
  chapter: PassageBookmarkChapter;
  page: BookChapterPage;
  viewer: string;
  locale: Locale;
  isCurrent: () => boolean;
  position: ReaderPassagePosition;
  reopen: (address: DevicePassageAddress) => void;
}) {
  const [rows, setRows] = useState<DevicePassageBookmark[]>([]);
  const [passage, setPassage] = useState('');
  const [savedName, setSavedName] = useState('');
  const [name, setName] = useState('');
  const [quotation, setQuotation] = useState('');
  const [matches, setMatches] = useState<QuotationMatch[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<
    'unavailable' | 'limit' | 'position' | 'missing' | 'too-many' | 'unconfirmed' | null
  >(null);
  const controls = useRef<HTMLDetailsElement>(null);
  const request = useRef<AbortController | null>(null);
  const opening = useRef<AbortController | null>(null);
  const options = { locale };

  useLayoutEffect(() => {
    setPassage('');
    setSavedName('');
    setRows([]);
    setName('');
    setQuotation('');
    setMatches([]);
    setBusy(false);
    setFeedback(null);
    return () => {
      request.current?.abort();
      request.current = null;
      opening.current = null;
    };
  }, [isCurrent, viewer]);

  async function reveal(address: DevicePassageAddress) {
    const state = await revealPassage(position, address, controls.current);
    if (!isCurrent() || state === 'retired') return;
    if (state !== 'unavailable' && controls.current) controls.current.open = false;
    setFeedback(state === 'unavailable' ? 'position' : null);
  }

  async function access(action?: DeviceAction) {
    if (!isCurrent() || request.current) return;
    const selected = typeof action !== 'function' && action?.kind === 'open' ? action.row : null;
    const edit = typeof action === 'function' || action?.kind !== 'open' ? action : undefined;
    const controller = new AbortController();
    request.current = controller;
    if (selected) {
      opening.current = controller;
      const cancel = () => controller.abort();
      const options = { signal: controller.signal, capture: true };
      window.addEventListener('blur', cancel, { signal: controller.signal });
      document.addEventListener('pointerdown', cancel, options);
      document.addEventListener('focusin', cancel, options);
    }
    setSavedName('');
    setBusy(true);
    setFeedback(null);
    const current = () => !controller.signal.aborted && isCurrent() && request.current === controller;
    try {
      const change = typeof edit === 'function' ? await edit() : edit;
      if (!current() || (typeof edit === 'function' && change === undefined)) return;
      if (change === null) {
        setFeedback('position');
        return;
      }
      const result = await devicePassageBookmarks(viewer, chapter.catalogueId, controller.signal, change);
      if (!current()) return;
      if (result.state === 'unavailable') {
        setRows([]);
        setFeedback('unavailable');
        return;
      }
      setRows(result.rows);
      if (selected) {
        // Another tab may have removed this row and saved a new one at the same block.
        const saved = result.rows.find((row) => row.id === selected.id);
        if (!controls.current?.open) return;
        if (!saved || !sameDevicePassage(saved.address, selected.address)) return setFeedback('position');
        open(saved.address);
      } else if (result.state === 'limit') setFeedback('limit');
      else if (change?.kind === 'save') {
        const saved = result.rows.find((row) => sameDevicePassage(row.address, change.address));
        if (saved?.name !== change.name.trim()) return setFeedback('unconfirmed');
        setSavedName(saved.name);
        setName('');
        setQuotation('');
        setMatches([]);
      }
    } catch {
      if (current()) setFeedback('unavailable');
    } finally {
      if (request.current === controller) {
        if (isCurrent()) setBusy(false);
        request.current = null;
        opening.current = null;
        if (selected) controller.abort();
      }
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !isCurrent()) return;
    const exact = quotation.trim();
    if (exact) {
      const found = position.findQuotation(exact);
      setMatches(found.state === 'matches' ? found.matches : []);
      setFeedback(found.state === 'too-many' ? 'too-many' : found.matches.length ? null : 'missing');
      return;
    }
    const captured = position.bookmark();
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

  function revealMatch({ blockId, offset }: QuotationMatch, text: string) {
    return position.revealQuotation(blockId, { offset, length: text.length, text }, controls.current);
  }

  async function previewQuotation(match: QuotationMatch) {
    const exact = quotation.trim();
    if (!exact || !isCurrent() || request.current) return;
    const result = await revealMatch(match, exact);
    if (!isCurrent() || result.state === 'retired') return;
    setFeedback(result.state === 'opened' ? null : 'position');
  }

  function saveQuotation(match: QuotationMatch) {
    const exact = quotation.trim();
    if (!name.trim() || !exact) return;
    void access(async () => {
      const result = await revealMatch(match, exact);
      if (result.state === 'retired') return undefined;
      if (result.state !== 'opened') return null;
      return {
        kind: 'save',
        name,
        address: { ...chapter, documentPosition: { blockId: match.blockId, offset: 0 }, quotation: result.selector },
      };
    });
  }

  function open(address: DevicePassageAddress) {
    if (!isCurrent()) return;
    if (!samePassageChapter(address, chapter)) {
      reopen(address);
      return;
    }
    // Collapsing the panel can scroll the document and retire a pending quotation verification.
    if (controls.current && !address.quotation) controls.current.open = false;
    void reveal(address);
  }

  function opensRetainedBody(address: DevicePassageAddress) {
    return (
      address.publicationRevisionId !== (page.currentReleaseRevisionId ?? chapter.publicationRevisionId) ||
      (address.occurrenceId === chapter.occurrenceId && !samePassageChapter(address, chapter))
    );
  }

  const message =
    feedback === 'limit'
      ? m.book_reader_bookmarks_limit({}, options)
      : feedback === 'position'
        ? m.book_reader_bookmarks_position_unavailable({}, options)
        : feedback === 'unavailable'
          ? m.book_reader_bookmarks_storage_unavailable({}, options)
          : feedback === 'missing'
            ? m.book_reader_quotation_missing({}, options)
            : feedback === 'too-many'
              ? m.book_reader_quotation_too_many({}, options)
              : feedback === 'unconfirmed'
                ? m.book_reader_bookmark_unconfirmed({}, options)
                : null;
  return (
    <>
      <NativeDisclosure
        ref={controls}
        data-bookmarks=""
        data-reading-pending={!!(name || quotation)}
        className="max-w-full bg-background open:basis-full [&>summary]:px-1 [&>summary]:no-underline"
        onToggle={(event) => {
          if (event.target !== event.currentTarget) return;

          setPassage(event.currentTarget.open ? position.passageText() : '');
          if (event.currentTarget.open) void access();
          else opening.current?.abort();
        }}
        label={
          <span className="flex min-w-0 items-center gap-2">
            <MonitorSmartphone aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0">{m.book_reader_bookmarks_device_only({}, options)}</span>
            <bdi
              className="hidden min-w-0 truncate font-normal text-muted-foreground group-open/disclosure:block"
              title={page.title}
            >
              {page.title}
            </bdi>
          </span>
        }
      >
        <div aria-busy={busy} className="grid min-w-0 grid-cols-1 gap-2">
          <p className="text-sm text-muted-foreground">{m.rw_reader_device_scope({}, options)}</p>
          {!quotation.trim() && passage && (
            <bdi data-slot="bookmark-passage" className="border-s-2 ps-2 font-serif leading-snug">
              {passage}
            </bdi>
          )}
          <form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={save}>
            <label className="grid min-w-0 flex-[1_1_10ch] gap-1 text-sm">
              {m.book_reader_bookmarks_name({}, options)}
              <Input
                readOnly={busy}
                value={name}
                maxLength={passageBookmarkNameLimit}
                onChange={(event) => {
                  setName(event.target.value);
                  setSavedName('');
                }}
              />
            </label>
            <label className="grid min-w-0 flex-[1_1_10ch] gap-1 text-sm">
              {m.book_reader_quotation_label({}, options)}
              <Input
                readOnly={busy}
                value={quotation}
                maxLength={quotationLengthLimit}
                onChange={(event) => {
                  setQuotation(event.target.value);
                  setMatches([]);
                  setFeedback(null);
                }}
              />
            </label>
            <Button type="submit" size="sm" className={bookmarkActionClassName} disabled={busy || !name.trim()}>
              {quotation.trim() ? m.book_reader_quotation_find({}, options) : m.book_reader_bookmarks_save({}, options)}
            </Button>
          </form>
          {savedName && (
            <p role="status" className="text-sm font-medium">
              {m.book_reader_bookmark_saved({ name: savedName }, options)}
            </p>
          )}
          {matches.length ? (
            <ol className="min-w-0 list-decimal space-y-2 ps-5">
              {matches.map((match) => (
                <li key={`${match.blockId}:${match.offset}`} className="space-y-1 text-sm">
                  <bdi className="wrap-anywhere">
                    {match.before}
                    <mark>{quotation.trim()}</mark>
                    {match.after}
                  </bdi>
                  <div className="flex flex-wrap gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={bookmarkActionClassName}
                      disabled={busy}
                      onClick={() => void previewQuotation(match)}
                    >
                      {m.book_reader_quotation_preview({}, options)}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={bookmarkActionClassName}
                      disabled={busy || !name.trim()}
                      onClick={() => saveQuotation(match)}
                    >
                      {m.book_reader_quotation_save({}, options)}
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
          {rows.length ? (
            <ul className="min-w-0 divide-y">
              {rows.map(({ id, address, name }) => (
                <PassageBookmarkRow
                  key={id}
                  name={name}
                  locale={locale}
                  busy={busy}
                  elsewhere={!samePassageChapter(address, chapter)}
                  retained={opensRetainedBody(address)}
                  open={() => void access({ kind: 'open', row: { id, address, name } })}
                  remove={() => void access({ kind: 'remove', id })}
                />
              ))}
            </ul>
          ) : !busy && !message ? (
            <p className="text-sm text-muted-foreground">{m.book_reader_bookmarks_empty({}, options)}</p>
          ) : null}
        </div>
      </NativeDisclosure>
      {message && (
        <p role="status" className="bg-background text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </>
  );
}
