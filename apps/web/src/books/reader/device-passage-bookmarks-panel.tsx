import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { MonitorSmartphone, ChevronDown, Trash2 } from 'lucide-react';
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

const bookmarkActionClassName = 'h-auto min-h-11 max-w-full py-1 sm:min-h-8 text-start wrap-anywhere whitespace-normal';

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
    if (state === 'opened' && address.quotation && controls.current) controls.current.open = false;
    setFeedback(state === 'opened' ? null : 'position');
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
        className="max-w-full bg-background open:basis-full [&>summary]:px-1 [&>summary]:no-underline"
        onToggle={(event) => {
          if (event.currentTarget.open) void access();
          else opening.current?.abort();
        }}
        label={
          <span className="flex min-w-0 items-center gap-2">
            <MonitorSmartphone aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0">{m.book_reader_bookmarks_device_only({}, options)}</span>
            <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 group-open/disclosure:rotate-180" />
          </span>
        }
      >
        <div aria-busy={busy} className="grid min-w-0 grid-cols-1 gap-2">
          <p className="text-sm text-muted-foreground">{m.rw_reader_device_scope({}, options)}</p>
          <form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={save}>
            <label className="grid min-w-0 flex-[1_1_10ch] gap-1 text-sm">
              {m.book_reader_bookmarks_name({}, options)}
              <Input
                className="min-h-11 sm:min-h-9"
                readOnly={busy}
                value={name}
                maxLength={passageBookmarkNameLimit}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="grid min-w-0 flex-[1_1_10ch] gap-1 text-sm">
              {m.book_reader_quotation_label({}, options)}
              <Input
                className="min-h-11 sm:min-h-9"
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
                <li key={id} className="flex min-w-0 items-center justify-between gap-2 py-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-auto min-h-11 min-w-0 flex-wrap justify-start whitespace-normal wrap-anywhere text-start sm:min-h-8"
                    disabled={busy}
                    onClick={() => void access({ kind: 'open', row: { id, address, name } })}
                  >
                    <bdi>{name}</bdi>
                    {opensRetainedBody(address) ? (
                      <span className="text-xs text-muted-foreground">
                        {m.book_reader_quotation_retained({}, options)}
                      </span>
                    ) : null}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-11 shrink-0 sm:size-9"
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
      </NativeDisclosure>
      {message && (
        <p role="status" className="bg-background text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </>
  );
}
