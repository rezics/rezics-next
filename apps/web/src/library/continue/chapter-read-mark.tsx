import { Button } from '@rezics/ui/shadcn/button';
import { QueryClientContext } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { CheckCheck, CircleCheck, RotateCw } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useCallback, useContext, useId, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AccountSync, syncChanged, useSyncEnabled } from '../../account-sync';
import type { BookChapterAddress } from '../../books/reader/source';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { useOperation, useSession } from '../application';
import { chapterMarks, chapterMarkScope, chapterMarkTarget, type ChapterMark } from './chapter-marks';
import { chapterMarkSync } from './chapter-mark-sync';
import { syncedReadingCopy } from './reading-sync-copy';
import { readingOrderStep } from './hosted-checkpoint-return';
import { NextInOrder } from './reading-order-panel';

type Admission = 'ready' | 'changed' | 'denied' | 'not-found' | 'unavailable';
type Props = {
  address: BookChapterAddress;
  title: string;
  subjectId: string;
  viewer: string;
  locale: Locale;
  isCurrent: () => boolean;
  refresh: () => void;
  verify: (signal: AbortSignal) => Promise<Admission>;
};

export function ChapterReadMark(props: Props) {
  const session = useSession();
  const admitted = useOperation('progress_session.list');
  if (!admitted || session.state !== 'signed-in' || session.subject !== props.viewer) return null;
  return <Mark key={props.viewer} {...props} />;
}

function Mark({ address, title, subjectId, viewer, locale, isCurrent, refresh, verify }: Props) {
  const router = useRouter({ warn: false });
  const client = useContext(QueryClientContext);
  const options = { locale };
  const request = useRef<AbortController | null>(null);
  const [mark, setMark] = useState<ChapterMark | 'storage' | 'unavailable' | 'stale'>();
  const [pending, setPending] = useState(false);
  const { publication, selection } = address;
  const description = useId();
  const [command, setCommand] = useState<HTMLElement | null>(null);
  const locateCommand = useCallback((section: HTMLDivElement | null) => {
    if (section)
      setCommand(section.closest('[data-reader-panel]')?.querySelector<HTMLElement>('[data-reader-mark]') ?? null);
  }, []);
  const scope = useMemo(
    () => chapterMarkScope(viewer, subjectId, publication.id, selection.bodyLanguage),
    [viewer, subjectId, publication.id, selection.bodyLanguage],
  );
  const chapter = useMemo(() => chapterMarkTarget(selection), [selection]);
  const adapter = useMemo(() => chapterMarkSync(viewer), [viewer]);
  const enabled = useSyncEnabled(viewer, 'chapter-marks');
  const [revision, received] = useReducer((n: number) => n + 1, 0);
  const seen = useRef(0);

  useLayoutEffect(() => {
    const load = async () => {
      const controller = new AbortController();
      request.current = controller;
      setMark(undefined);
      setPending(false);
      const marks = await chapterMarks(scope, [chapter], controller.signal);
      if (request.current !== controller || !isCurrent()) return;
      request.current = null;
      setMark(marks?.get(chapter.occurrence) ?? 'storage');
    };
    const retire = () => {
      request.current?.abort();
      request.current = null;
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && isCurrent()) void load();
    };
    void load();
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', restore);
    return () => {
      retire();
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', restore);
    };
  }, [scope, chapter, isCurrent]);

  const stale = mark === 'stale';
  const retry = mark === 'storage' || mark === 'unavailable';
  useLayoutEffect(() => {
    if (seen.current === revision || !mark || pending || stale || retry) return;
    const controller = new AbortController();
    void chapterMarks(scope, [chapter], controller.signal).then((marks) => {
      if (controller.signal.aborted || !isCurrent()) return;
      seen.current = revision;
      setMark(marks?.get(chapter.occurrence) ?? 'storage');
    });
    return () => controller.abort();
  }, [revision, mark, pending, stale, retry, scope, chapter, isCurrent]);
  async function act() {
    if (!mark || request.current || !isCurrent()) return;
    if (stale) return refresh();
    const controller = new AbortController();
    request.current = controller;
    const current = () => request.current === controller && isCurrent();
    setPending(true);
    try {
      const result = await verify(controller.signal);
      if (!current()) return;
      // A fresh changed body is actionable. A changed admission retires the action.
      if (result !== 'ready') return setMark(result === 'unavailable' ? 'unavailable' : 'stale');
      // Recovery observes the committed record first. Never replay an uncertain toggle.
      const change = retry
        ? undefined
        : { chapter, read: mark !== 'read', current, committed: () => syncChanged(viewer, 'chapter-marks') };
      const marks = await chapterMarks(scope, [chapter], controller.signal, change);
      if (current()) setMark(marks?.get(chapter.occurrence) ?? 'storage');
    } catch {
      if (current()) setMark('unavailable');
    } finally {
      if (current()) {
        request.current = null;
        setPending(false);
      }
    }
  }

  if (!mark) return null;
  const step = router && client && readingOrderStep(router, client, locale, viewer, subjectId);
  const currentPick = step && step.opened;
  const Icon = stale || retry ? RotateCw : mark === 'read' ? CheckCheck : CircleCheck;
  const notice = pending
    ? m.gapedition_checking({}, options)
    : stale
      ? m.readmark_stale({}, options)
      : mark === 'storage'
        ? m.chapterqueue_storage({}, options)
        : mark === 'unavailable'
          ? m.readmark_unavailable({}, options)
          : mark === 'changed'
            ? m.chapterqueue_changed({}, options)
            : null;
  const action = (
    <>
      <Button
        type="button"
        variant={command ? 'ghost' : 'outline'}
        className={command ? 'reading-tool-row' : 'ui-control h-auto max-w-full whitespace-normal'}
        aria-describedby={notice ? `${description} ${description}-status` : description}
        aria-disabled={pending}
        aria-pressed={retry || stale ? undefined : mark === 'read'}
        onClick={act}
      >
        <Icon aria-hidden />
        {stale
          ? m.book_reader_checkpoint_recover_current({}, options)
          : retry
            ? m.readmark_retry({}, options)
            : mark === 'read'
              ? m.readmark_undo({}, options)
              : m.readmark_action({}, options)}
      </Button>
      {notice && (
        <p id={`${description}-status`} className="px-2 pb-1 text-sm text-muted-foreground" role="status">
          {notice}
        </p>
      )}
    </>
  );
  return (
    <>
      <div ref={locateCommand} className="grid min-w-0 gap-2 text-sm wrap-anywhere" data-reading-pending={pending}>
        {/* Keep one mark owner. Only its command belongs in the primary tools list. */}
        {command ? createPortal(action, command) : action}
        <div id={description} className="grid min-w-0 gap-0.5">
          <bdi className="font-medium">{title}</bdi>
          {!stale && !retry && (
            <span className="text-muted-foreground">
              {enabled ? syncedReadingCopy[locale].reader : m.readmark_hint({}, options)}
            </span>
          )}
        </div>
        <div className="min-w-0 empty:hidden">
          <AccountSync adapter={adapter} onApplied={received} />
        </div>
      </div>
      {step &&
        currentPick &&
        currentPick.catalogueId === publication.id &&
        currentPick.expected.release === publication.releaseRevisionId &&
        currentPick.expected.structure === publication.structureRevisionId &&
        currentPick.language === selection.bodyLanguage &&
        currentPick.occurrence === chapter.occurrence &&
        currentPick.body === chapter.body && (
          <NextInOrder
            key={JSON.stringify([subjectId, chapter, step.index])}
            viewer={viewer}
            locale={locale}
            pick={step.pick}
            index={step.index}
            total={step.total}
            disabled={pending}
            stale={stale && step.pick?.subjectId === subjectId}
            current={() => isCurrent() && step.current()}
            open={(href) => {
              if (isCurrent() && !request.current) void step.advance(href);
            }}
            back={() => {
              if (isCurrent() && !request.current) step.back();
            }}
          />
        )}
    </>
  );
}
