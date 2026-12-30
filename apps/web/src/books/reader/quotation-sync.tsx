import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Cloud } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { AccountSync, SyncCapacityError, useSyncEnabled } from '../../account-sync';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ReaderPassagePosition } from './checkpoint-position';
import {
  devicePassageBookmarks,
  sameDevicePassage,
  type DevicePassageAddress,
  type DevicePassageBookmark,
} from './device-passage-bookmarks';
import { PassageBookmarkRow } from './passage-bookmark-row';
import { samePassageChapter, type PassageBookmarkChapter } from './passage-bookmarks';
import { revealPassage } from './passage-destination';
import { quotationCopy } from './quotation-sync-copy';
import { quotationLibrary, type SavedQuotation } from './quotation-sync-store';

type Action =
  | { kind: 'add' | 'preview'; row: DevicePassageBookmark }
  | { kind: 'open' | 'remove'; row: SavedQuotation };

export function QuotationSync({
  controls,
  viewer,
  chapter,
  locale,
  isCurrent,
  position,
  reopen,
  retained,
}: {
  controls: RefObject<HTMLDetailsElement | null>;
  viewer: string;
  chapter: PassageBookmarkChapter;
  locale: Locale;
  isCurrent: () => boolean;
  position: ReaderPassagePosition;
  reopen: (address: DevicePassageAddress) => void;
  retained: (address: DevicePassageAddress) => boolean;
}) {
  const copy = quotationCopy[locale];
  const listId = useId();
  const library = useMemo(() => quotationLibrary(viewer, isCurrent), [viewer, isCurrent]);
  const enabled = useSyncEnabled(viewer, library.adapter.area);
  const [snapshot, setSnapshot] = useState<{ saved: SavedQuotation[]; device: DevicePassageBookmark[] }>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => {
    setMessage('');
    setRevision((value) => value + 1);
  }, []);
  const options = { locale };
  const missing = m.book_reader_bookmarks_position_unavailable({}, options);
  const unavailable = m.book_reader_bookmarks_storage_unavailable({}, options);
  const catalogue = chapter.catalogueId;

  useLayoutEffect(() => {
    setSnapshot(undefined);
    setMessage('');
    setBusy(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [library, catalogue, enabled]);

  useLayoutEffect(() => {
    if (!controls.current?.open || busy || !isCurrent()) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([library.list(signal, catalogue), devicePassageBookmarks(viewer, catalogue, signal)])
      .then(([saved, device]) => {
        if (signal.aborted || !isCurrent()) return;
        if (device.state !== 'ready') setMessage(unavailable);
        setSnapshot({ saved, device: device.state === 'ready' ? device.rows : [] });
      })
      .catch(() => {
        if (signal.aborted || !isCurrent()) return;
        setSnapshot(undefined);
        setMessage(unavailable);
      });
    return () => controller.abort();
  }, [library, viewer, catalogue, controls, isCurrent, busy, revision, unavailable, enabled]);

  async function act(action: Action) {
    if (!controls.current?.open || !isCurrent() || request.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    const current = () => !signal.aborted && isCurrent() && controls.current?.open;
    setBusy(true);
    setMessage('');
    try {
      if (action.kind === 'open') {
        const stop = () => controller.abort();
        window.addEventListener('blur', stop, { signal });
        document.addEventListener('pointerdown', stop, { capture: true, signal });
        document.addEventListener('focusin', stop, { capture: true, signal });
        const rows = await library.list(signal, catalogue);
        if (!current()) return;
        const saved = rows.find((row) => row.id === action.row.id);
        if (!saved || saved.name !== action.row.name) return setMessage(copy.changed);
        if (!samePassageChapter(saved.address, chapter)) return reopen(saved.address);
        // The Reader now owns interaction cancellation, including a folded quotation.
        document.removeEventListener('focusin', stop, true);
        const result = await revealPassage(position, saved.address, controls.current);
        if (!current() || result === 'retired') return;
        if (result === 'unavailable') return setMessage(missing);
        if (controls.current) controls.current.open = false;
        return;
      }
      if (action.kind === 'remove') {
        const removed = await library.remove(action.row, signal);
        if (!current()) return;
        if (!removed) return setMessage(copy.changed);
      } else {
        const { address } = action.row;
        if (!enabled || !address.quotation || !samePassageChapter(address, chapter)) return;
        const result = await position.revealQuotation(
          address.documentPosition.blockId,
          address.quotation,
          controls.current,
        );
        if (!current() || result.state === 'retired') return;
        if (result.state !== 'opened') return setMessage(missing);
        if (action.kind === 'preview') return;
        const added = await library.add(action.row, signal);
        if (!current()) return;
        if (!added) return setMessage(copy.changed);
        setMessage(copy.kept + ' · ' + action.row.name);
      }
    } catch (error) {
      if (current()) setMessage(error instanceof SyncCapacityError ? copy.full : unavailable);
    } finally {
      controller.abort();
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const available = snapshot?.device.filter(
    ({ address }) =>
      address.quotation &&
      samePassageChapter(address, chapter) &&
      !snapshot.saved.some((row) => sameDevicePassage(row.address, address)),
  );
  return (
    <details
      ref={controls}
      data-slot="bookmark-sync"
      data-bookmarks="sync"
      className="min-w-0"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        if (!event.currentTarget.open) {
          request.current?.abort();
          setSnapshot(undefined);
        }
        refresh();
      }}
    >
      <NativeDisclosureSummary className="flex min-h-11 items-center gap-2 px-2 font-medium">
        <span className="flex flex-1 items-center gap-2">
          <Cloud aria-hidden className="size-4" />
          {m.book_reader_bookmarks_sync({}, options)}
        </span>
      </NativeDisclosureSummary>
      <div className="grid min-w-0 gap-2 px-2 pb-2">
        <h3 className="font-medium">{copy.title}</h3>
        <p className="text-muted-foreground">{enabled ? copy.scope : copy.paused}</p>
        <AccountSync adapter={library.adapter} explain={copy.scope} onApplied={refresh} />
        <div aria-busy={busy} className="grid min-w-0 gap-1">
          <p role="status" className="wrap-anywhere empty:hidden">
            {message}
          </p>
          {!!snapshot?.saved.length && (
            <ul className="min-w-0 divide-y" aria-label={copy.kept}>
              {snapshot.saved.map((row) => (
                <PassageBookmarkRow
                  key={row.id + row.name}
                  name={row.name}
                  saved={false}
                  locale={locale}
                  busy={busy}
                  retained={retained(row.address)}
                  elsewhere={!samePassageChapter(row.address, chapter)}
                  open={() => void act({ kind: 'open', row })}
                  remove={() => void act({ kind: 'remove', row })}
                />
              ))}
            </ul>
          )}
          {enabled && !!available?.length && (
            <>
              <p className="font-medium">{copy.pick}</p>
              <ul className="min-w-0 divide-y">
                {available.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center gap-x-2 py-1">
                    <bdi id={listId + row.id} className="min-w-0 grow font-medium wrap-anywhere">
                      {row.name}
                    </bdi>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="ui-control-sm"
                      aria-describedby={listId + row.id}
                      disabled={busy}
                      onClick={() => void act({ kind: 'preview', row })}
                    >
                      {m.book_reader_quotation_preview({}, options)}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="ui-control-sm"
                      aria-describedby={listId + row.id}
                      disabled={busy}
                      onClick={() => void act({ kind: 'add', row })}
                    >
                      {copy.add}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {enabled && snapshot && !available?.length && !snapshot.saved.length && !message && <p>{copy.hint}</p>}
        </div>
      </div>
    </details>
  );
}
