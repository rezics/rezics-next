import { useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { csrfHeaders } from '../session/browser-state';
import type { PrivateReaderOrigin } from './private-reader-origin';
import { inspectRestrictedOriginal } from './restricted-original-action';

type Props = { origin: PrivateReaderOrigin; reportId: string; revisionId: string; isCurrent(): boolean };

/** Keep evidence out of route data, query caches, clipboard helpers and persistence. */
export function RestrictedOriginal({ reportId, revisionId, origin, isCurrent }: Props) {
  const [pending, setPending] = useState(false);
  const [original, setOriginal] = useState<string | null>();
  useEffect(() => {
    const clear = () => setOriginal(undefined);
    window.addEventListener('pagehide', clear);
    return () => window.removeEventListener('pagehide', clear);
  }, []);
  async function open() {
    if (pending || !isCurrent()) return;
    setPending(true);
    try {
      const result = await inspectRestrictedOriginal({ data: { reportId, origin }, headers: csrfHeaders() });
      if (isCurrent()) setOriginal(result?.revisionId === revisionId ? result.text : null);
    } catch {
      if (isCurrent()) setOriginal(null);
    } finally {
      if (isCurrent()) setPending(false);
    }
  }
  return (
    <section className="grid gap-2 text-sm">
      <p className="text-muted-foreground">{m.moderation_evidence_notice()}</p>
      {typeof original === 'string' ? (
        <>
          <Button variant="outline" size="sm" onClick={() => setOriginal(undefined)}>
            {m.moderation_evidence_close()}
          </Button>
          <p className="max-h-96 overflow-y-auto whitespace-pre-wrap wrap-anywhere" dir="auto">
            {original}
          </p>
        </>
      ) : (
        <>
          <Button variant="outline" size="sm" disabled={pending} onClick={open}>
            {m.moderation_evidence_open()}
          </Button>
          {original === null && <p role="alert">{m.moderation_evidence_unavailable()}</p>}
        </>
      )}
    </section>
  );
}
