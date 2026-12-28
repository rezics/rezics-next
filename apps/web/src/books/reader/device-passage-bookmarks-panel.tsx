import { QueryClientContext } from '@tanstack/react-query';
import { readerSessionSource } from '../../reader/lifetime';
import { quotationCopy } from './quotation-sync-copy';
import { QuotationSync } from './quotation-sync';
import { isQuotationOwner } from './quotation-sync-store';
import { BookmarkPassage, usePassageDraft } from './passage-bookmark-draft';
import { PassageBookmarkRow } from './passage-bookmark-row';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { MonitorSmartphone } from 'lucide-react';
import {
  useCallback,
  useContext,
  useSyncExternalStore,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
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

type Props = {
  chapter: PassageBookmarkChapter;
  page: BookChapterPage;
  viewer: string;
  locale: Locale;
  isCurrent: () => boolean;
  position: ReaderPassagePosition;
  reopen: (address: DevicePassageAddress) => void;
};

export function DevicePassageBookmarks(props: Props) {
  const { viewer, chapter, page, isCurrent } = props;
  const session = readerSessionSource(useContext(QueryClientContext));
  const revision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const syncPanel = useRef<HTMLDetailsElement>(null);
  const admitted = useCallback(() => {
    const account = session.read();
    return (
      account?.state === 'signed-in' &&
      account.subject === viewer &&
      isQuotationOwner(viewer) &&
      session.snapshot() === revision &&
      isCurrent()
    );
  }, [session, viewer, revision, isCurrent]);
  const retained = (address: DevicePassageAddress) =>
    address.publicationRevisionId !== (page.currentReleaseRevisionId ?? chapter.publicationRevisionId) ||
    (address.occurrenceId === chapter.occurrenceId && !samePassageChapter(address, chapter));
  const sync = admitted();
  return (
    <>
      <DeviceList
        {...props}
        retained={retained}
        showSync={
          sync
            ? () => {
                const panel = syncPanel.current;
                if (!admitted() || !panel) return;
                panel.open = true;
                panel.querySelector('summary')?.focus();
              }
            : undefined
        }
      />
      {sync && (
        <QuotationSync
          {...props}
          key={viewer + revision}
          controls={syncPanel}
          isCurrent={admitted}
          retained={retained}
        />
      )}
    </>
  );
}

function DeviceList({
  chapter,
  page,
  viewer,
  locale,
  isCurrent,
  position,
  reopen,
  retained,
  showSync,
}: Props & {
  retained: (address: DevicePassageAddress) => boolean;
  showSync: (() => void) | undefined;
}) {
  const [rows, setRows] = useState<DevicePassageBookmark[]>([]);
  const draft = usePassageDraft(position);
  const { name, setName, reset } = draft;
  const [savedId, setSavedId] = useState('');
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
    reset();
    setSavedId('');
    setRows([]);
    setQuotation('');
    setMatches([]);
    setBusy(false);
    setFeedback(null);
    return () => {
      request.current?.abort();
      request.current = null;
      opening.current = null;
    };
  }, [isCurrent, viewer, reset]);

  useLayoutEffect(() => {
    // A bookmark removed in another tab can take the focused row with it.
    if (feedback === 'position' && controls.current?.open && isCurrent() && document.activeElement === document.body)
      controls.current.querySelector('summary')?.focus();
  }, [feedback, isCurrent]);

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
    setSavedId('');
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
        setSavedId(saved.id);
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
    const captured = draft.target;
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
    // Keep the panel open for an unavailable target. A successful reveal closes it.
    void reveal(address);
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
    <NativeDisclosure
      ref={controls}
      data-bookmarks=""
      data-reading-pending={!!(name || quotation)}
      className="max-w-full bg-background open:basis-full [&>summary]:px-1 [&>summary]:no-underline"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;

        draft.toggle(event.currentTarget.open);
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
        {!quotation.trim() && <BookmarkPassage draft={draft} locale={locale} busy={busy} />}
        <form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={save}>
          <label className="grid min-w-0 flex-[1_1_8rem] gap-1 text-sm">
            {m.book_reader_bookmarks_name({}, options)}
            <Input
              readOnly={busy}
              value={name}
              maxLength={passageBookmarkNameLimit}
              onChange={(event) => {
                setName(event.target.value);
                setSavedId('');
              }}
            />
          </label>
          <label className="grid min-w-0 flex-[1_1_8rem] gap-1 text-sm">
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
          <Button
            type="submit"
            size="sm"
            className={bookmarkActionClassName}
            disabled={busy || !name.trim() || (!quotation.trim() && !draft.target)}
          >
            {quotation.trim() ? m.book_reader_quotation_find({}, options) : m.book_reader_bookmarks_save({}, options)}
          </Button>
        </form>
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {message}
        </p>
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
        {showSync && rows.some(({ address }) => address.quotation && samePassageChapter(address, chapter)) && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="ui-control-sm justify-self-start"
            disabled={busy}
            onClick={() => {
              if (controls.current) controls.current.open = false;
              showSync();
            }}
          >
            {quotationCopy[locale].title}
          </Button>
        )}
        {rows.length ? (
          <ul className="min-w-0 divide-y">
            {rows.map(({ id, address, name }) => (
              <PassageBookmarkRow
                key={id}
                saved={savedId === id}
                name={name}
                locale={locale}
                busy={busy}
                elsewhere={!samePassageChapter(address, chapter)}
                retained={retained(address)}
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
  );
}
