import { Button } from '@rezics/ui/shadcn/button';
import { Check } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { BookChapterAddress } from '../../books/reader/source';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { useOperation, useSession } from '../application';
import { chapterMarks, chapterMarkScope, chapterMarkTarget, type ChapterMark } from './chapter-marks';

type Admission = 'ready' | 'changed' | 'denied' | 'not-found' | 'unavailable';
type Props = {
  address: BookChapterAddress;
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
  return <Mark {...props} />;
}

function Mark({ address, subjectId, viewer, locale, isCurrent, refresh, verify }: Props) {
  const options = { locale };
  const request = useRef<AbortController | null>(null);
  const [mark, setMark] = useState<ChapterMark | 'storage' | Exclude<Admission, 'ready'>>();
  const [pending, setPending] = useState(false);
  const { publication, selection } = address;
  const scope = chapterMarkScope(viewer, subjectId, publication.id, selection.bodyLanguage);
  const chapter = chapterMarkTarget(selection);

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
  }, [address, subjectId, viewer, isCurrent]);

  const stale = mark === 'changed' || mark === 'denied' || mark === 'not-found';
  const retry = mark === 'storage' || mark === 'unavailable';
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
      if (result !== 'ready') return setMark(result);
      // Recovery observes the committed record first. Never replay an uncertain toggle.
      const change = retry ? undefined : { chapter, read: mark !== 'read', current };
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
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm wrap-anywhere"
      data-reading-pending={pending}
    >
      <Button
        variant={mark === 'read' ? 'secondary' : 'outline'}
        className="ui-control max-w-full whitespace-normal"
        aria-disabled={pending}
        aria-pressed={retry || stale ? undefined : mark === 'read'}
        onClick={act}
      >
        {stale ? (
          m.book_reader_checkpoint_recover_current({}, options)
        ) : retry ? (
          m.readmark_retry({}, options)
        ) : mark === 'read' ? (
          <>
            <Check aria-hidden />
            {m.readmark_undo({}, options)}
          </>
        ) : (
          m.readmark_action({}, options)
        )}
      </Button>
      <span role="status" className="text-muted-foreground">
        {pending ? (
          m.gapedition_checking({}, options)
        ) : stale ? (
          m.readmark_stale({}, options)
        ) : mark === 'storage' ? (
          m.chapterqueue_storage({}, options)
        ) : mark === 'unavailable' ? (
          m.readmark_unavailable({}, options)
        ) : (
          <>
            {mark === 'changed' && <strong>{m.chapterqueue_changed({}, options)} · </strong>}
            {m.readmark_hint({}, options)}
          </>
        )}
      </span>
    </div>
  );
}
