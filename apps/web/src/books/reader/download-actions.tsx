import { useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Ellipsis, Trash2 } from 'lucide-react';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { downloadChoices } from './download-choices';
import {
  bridgeForNativeHost,
  isDesktopDownload,
  removeReviewedDownload,
  watchDownloadScope,
  readDownloadedChapters,
  subscribeOfflineBookChanges,
  type NativeOfflineBookBridge,
} from './download-host';
import type { DownloadedChapter } from './download-selection';

type Choice = ReturnType<typeof downloadChoices>[number];
type State = 'reading' | 'unavailable' | 'changed' | 'ready' | 'checking' | 'removing' | 'failed';

export function DownloadMenu({
  locale,
  chapter,
  open,
  onOpenChange,
  removing,
  describedBy,
  children,
}: {
  locale: Locale;
  chapter: DownloadedChapter | Choice;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  removing: boolean;
  describedBy?: string;
  children: ReactNode;
}) {
  const label = m.library_copy_more_actions({}, { locale });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!removing) onOpenChange(next);
      }}
    >
      <DialogTrigger
        render={
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-11 shrink-0"
            aria-label={label}
            aria-describedby={describedBy}
            disabled={removing}
          />
        }
      >
        <Ellipsis aria-hidden />
      </DialogTrigger>
      <DialogContent
        showCloseButton={!removing}
        className="max-h-[85dvh] grid-cols-1 gap-3 overflow-y-auto wrap-anywhere"
      >
        <DialogTitle className="pe-8">{label}</DialogTitle>
        <DialogDescription>
          <bdi>{chapter.chapterTitle}</bdi> · <bdi>{chapter.publicationTitle}</bdi>
        </DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Only the exact public metadata can be checked. Never look up readers or positions for a removal. */
export function DownloadActions({
  bridge,
  chapter,
  locale,
  onBusy,
  onFocusAfterRemoval,
}: {
  bridge: NativeOfflineBookBridge;
  chapter: DownloadedChapter | Choice;
  locale: Locale;
  onBusy: (busy: boolean) => void;
  onFocusAfterRemoval: () => void;
}) {
  const session = readerSessionSource(useContext(QueryClientContext));
  const { href, publicationTitle, chapterTitle } = chapter;
  const [state, setState] = useState<State>();
  const [verified, setVerified] = useState<Choice>();
  const pending = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const id = useId();
  const options = { locale };
  const reviewing = !!state;
  const returning = useRef(false);

  useLayoutEffect(() => {
    if (reviewing) cancel.current?.focus();
    else if (returning.current) trigger.current?.focus();
    returning.current = reviewing;
  }, [reviewing]);

  useLayoutEffect(() => {
    const reset = () => {
      pending.current?.abort();
      pending.current = null;
      setState(undefined);
      setVerified(undefined);
    };
    const stopSession = session.subscribe(reset);
    const stopScope = watchDownloadScope(bridge, reset);
    const stop = subscribeOfflineBookChanges((change) => {
      if (change.href !== href) return;
      if (change.kind === 'removed' && document.activeElement === confirm.current) onFocusAfterRemoval();
      reset();
    });
    return () => {
      pending.current?.abort();
      stop();
      stopSession();
      stopScope?.();
    };
  }, [bridge, href, session]);

  function dismiss() {
    if (state === 'removing') return;
    pending.current?.abort();
    pending.current = null;
    setState(undefined);
    setVerified(undefined);
  }

  async function check(commit: boolean) {
    if (pending.current || !bridge.listExactChapters || !bridge.removeExactChapter) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setState(commit ? 'checking' : 'reading');
    try {
      const result = await readWithin(() => bridge.listExactChapters!(), signal, 5_000);
      if (signal.aborted) return;
      const chapters = readDownloadedChapters(result);
      if (!chapters) {
        cancel.current?.focus();
        return setState('unavailable');
      }
      const current = downloadChoices(chapters, locale).find((row) => row.href === href);
      if (
        !current ||
        current.chapterTitle !== chapterTitle ||
        current.publicationTitle !== publicationTitle ||
        bridgeForNativeHost() !== bridge
      ) {
        cancel.current?.focus();
        return setState('changed');
      }
      if (!commit) {
        setVerified(current);
        return setState('ready');
      }
      // After dispatch the native operation cannot be cancelled.
      setState('removing');
      onBusy(true);
      try {
        await removeReviewedDownload(bridge, href);
      } catch {
        if (!signal.aborted) setState('failed');
      } finally {
        onBusy(false);
      }
    } catch {
      if (!signal.aborted) {
        cancel.current?.focus();
        setState('unavailable');
      }
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  if (!state)
    return (
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="ui-control gap-2"
        onClick={() => void check(false)}
      >
        <Trash2 aria-hidden="true" className="size-4 shrink-0" />
        {m.book_reader_offline_remove({}, options)}
      </Button>
    );

  const busy = state === 'removing';
  const choice = verified ?? ('pins' in chapter ? chapter : downloadChoices([chapter], locale)[0]);
  return (
    <div
      role="group"
      aria-labelledby={id}
      aria-describedby={id + '-scope'}
      className="grid w-full min-w-0 gap-2 rounded-lg bg-muted px-2 py-3 text-sm wrap-anywhere sm:px-3"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing || busy) return;
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
    >
      <div id={id} className="grid min-w-0 gap-0.5">
        <span className="sr-only">
          <bdi>{chapterTitle}</bdi> · <bdi>{publicationTitle}</bdi>
        </span>
        <span className="flex flex-wrap gap-x-2">
          {choice && (
            <>
              <bdi>{choice.language}</bdi>
              <bdi>
                {m.book_reader_offline_version({ id: choice.version ?? shortenIdentifier(choice.release) }, options)}
              </bdi>
              {choice.pins.map((pin) => (
                <bdi key={pin}>{pin}</bdi>
              ))}
            </>
          )}
        </span>
      </div>
      <p id={id + '-scope'}>
        {isDesktopDownload(bridge)
          ? m.book_reader_offline_remove_desktop({}, options)
          : m.book_reader_offline_remove_android({}, options)}
      </p>
      <p role="status" className="font-medium empty:hidden">
        {state === 'unavailable'
          ? m.book_reader_offline_list_failed({}, options)
          : state === 'changed'
            ? m.book_reader_offline_remove_changed({}, options)
            : state === 'failed'
              ? m.book_reader_offline_remove_failed({}, options)
              : state === 'reading' || state === 'checking'
                ? m.candidate_loading({}, options)
                : busy
                  ? m.book_reader_offline_removing({}, options)
                  : null}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button ref={cancel} type="button" variant="outline" className="ui-control" disabled={busy} onClick={dismiss}>
          {m.action_cancel({}, options)}
        </Button>
        {state === 'unavailable' ? (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              cancel.current?.focus();
              void check(false);
            }}
          >
            {m.library_progress_retry({}, options)}
          </Button>
        ) : verified && state !== 'changed' && state !== 'reading' ? (
          <Button
            ref={confirm}
            type="button"
            variant="destructive"
            className="ui-control aria-disabled:opacity-50"
            aria-describedby={id + ' ' + id + '-scope'}
            aria-disabled={busy || state === 'checking'}
            onClick={() => void check(true)}
          >
            {m.book_reader_offline_remove({}, options)}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
