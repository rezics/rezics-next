import { ficLinkFile } from '@rezics/operations/fic-source';
import { Button } from '@rezics/ui/shadcn/button';
import { Download } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useConversations } from '../conversation-services';
import type { FicTab } from './browser';
import { ficImport } from '../studio';
import { Open } from './choice';
import { ficLabels as t } from './fic-labels';
import { readingLocale } from './reading-locale';
import { useCapture } from './services';

const filename = 'rezics-fic-link.json';
type Reviewed = Extract<FicTab, { kind: 'ready' }>;

// Receive the query started by the reader. Mounts, redraws and menu requests never read a tab.
export function FicTransfer({
  initial,
  webOrigin,
  close,
}: {
  initial: Promise<FicTab>;
  webOrigin: string;
  close: () => void;
}) {
  const { readFicTab, sendToFic } = useCapture();
  const { download } = useConversations();
  const [review, setReview] = useState<FicTab>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'requested' | 'failed' | 'blocked' | 'sent'>();
  const turn = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const destination = webOrigin && webOrigin === import.meta.env.REZICS_WEB_ORIGIN ? ficImport : undefined;

  function same(next: FicTab, approved: Reviewed) {
    return (
      next.kind === 'ready' &&
      next.tabId === approved.tabId &&
      next.windowId === approved.windowId &&
      next.source === approved.source
    );
  }

  async function send(approved: Reviewed) {
    if (busy || !destination) return;
    const current = ++turn.current;
    setBusy(true);
    setResult(undefined);
    let changed = false;
    try {
      await sendToFic(approved.source, async () => {
        if (current !== turn.current) return false;
        changed = !same(await readFicTab(approved.tabId), approved);
        return !changed && current === turn.current;
      });
      if (current === turn.current) setResult('sent');
    } catch {
      if (current !== turn.current) return;
      if (changed) {
        setReview({ kind: 'changed' });
        heading.current?.focus();
      } else setResult('blocked');
    } finally {
      if (current === turn.current) setBusy(false);
    }
  }

  async function check(request: Promise<FicTab>, approved?: Reviewed) {
    const current = ++turn.current;
    setResult(undefined);
    setBusy(true);
    const next = await request.catch(() => ({ kind: 'unavailable' as const }));
    if (current !== turn.current) return;
    setBusy(false);
    if (!approved) {
      setReview(next);
      return;
    }
    if (!same(next, approved)) {
      setReview({ kind: 'changed' });
      heading.current?.focus();
      return;
    }
    const file = ficLinkFile(approved.source);
    if (!file) {
      setReview({ kind: 'invalid' });
      return;
    }
    try {
      download(filename, new Blob([JSON.stringify(file)], { type: 'application/json' }));
      setResult('requested');
    } catch {
      setResult('failed');
    }
  }

  useLayoutEffect(() => {
    heading.current?.focus();
    void check(initial);
    return () => {
      turn.current++;
    };
  }, [initial]);

  return (
    <div
      className="stack"
      lang={readingLocale}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <div className="row justify-between">
        <h1 ref={heading} tabIndex={-1}>
          {t.title}
        </h1>
        <Button className="ui-control-sm" variant="ghost" size="sm" type="button" onClick={close}>
          {t.close}
        </Button>
      </div>
      {busy && <p role="status">{t.checking}</p>}
      {review?.kind === 'ready' ? (
        <>
          <div className="grid gap-2">
            <p>{t.source}</p>
            <bdi className="font-semibold text-balance select-text" dir="ltr">
              {review.source}
            </bdi>
          </div>
          {destination && (
            <div className="grid gap-2">
              <small dir="ltr">{destination}</small>
              <Button
                type="button"
                className="ui-control h-auto whitespace-normal"
                disabled={busy}
                onClick={() => void send(review)}
              >
                {t.send}
              </Button>
              {(result === 'blocked' || result === 'sent') && (
                <p role={result === 'blocked' ? 'alert' : 'status'}>{t[result]}</p>
              )}
            </div>
          )}
          <div className="grid gap-2 border-y py-3">
            <strong dir="ltr">{filename}</strong>
            <p>{t.privateFile}</p>
            <Button
              className="ui-control h-auto whitespace-normal"
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void check(readFicTab(review.tabId), review)}
            >
              <Download aria-hidden />
              {t.download}
            </Button>
            {(result === 'failed' || result === 'requested') && (
              <p role={result === 'failed' ? 'alert' : 'status'}>{t[result]}</p>
            )}
          </div>
          <div className="grid gap-2">
            <h2>{t.destination}</h2>
            <p>{t.steps}</p>
            {destination && (
              <div className="row">
                <Open href={destination}>{t.open}</Open>
              </div>
            )}
          </div>
        </>
      ) : (
        review &&
        !busy && (
          <>
            <p role="alert">{t[review.kind]}</p>
            <div className="row">
              <Button className="ui-control" type="button" onClick={() => void check(readFicTab())}>
                {t.retry}
              </Button>
            </div>
          </>
        )
      )}
    </div>
  );
}
