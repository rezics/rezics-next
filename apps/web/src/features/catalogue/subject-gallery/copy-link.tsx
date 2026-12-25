import { Button } from '@rezics/ui/shadcn/button';
import { Link2 } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ShareLinkField } from '../../../media/share-link-field';
import { m } from '../../../paraglide/messages.js';
import { browserPublicOrigin } from '../../../shell/origin';

/** Mounted for one selected statement. A late clipboard response cannot label another item. */
export function GalleryCopyLink({ href }: { href: string }) {
  const [result, setResult] = useState<'idle' | 'pending' | 'copied' | { url: string }>('idle');
  const trigger = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const description = useId();
  useLayoutEffect(() => {
    if (typeof result === 'object' && document.activeElement === trigger.current) {
      field.current?.focus({ preventScroll: true });
      field.current?.scrollIntoView({ block: 'center' });
    }
  }, [result]);
  async function copy() {
    if (result === 'pending') return;
    const url = new URL(href, browserPublicOrigin()).href;
    setResult('pending');
    try {
      await navigator.clipboard.writeText(url);
      setResult('copied');
    } catch {
      setResult({ url });
    }
  }
  function close() {
    setResult('idle');
    trigger.current?.focus();
  }
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ui-control"
        ref={trigger}
        aria-label={m.report_copy()}
        aria-busy={result === 'pending'}
        aria-disabled={result === 'pending'}
        onClick={copy}
      >
        <Link2 aria-hidden />
        <span aria-hidden="true">{result === 'copied' ? m.report_copy_success() : m.report_copy()}</span>
      </Button>
      <p role="status" id={description} className={result === 'copied' ? 'sr-only' : 'empty:hidden'}>
        {result === 'copied'
          ? m.report_copy_success()
          : typeof result === 'object'
            ? m.report_copy_recovery_description()
            : null}
      </p>
      {typeof result === 'object' && (
        <>
          <ShareLinkField
            ref={field}
            aria-label={m.report_copy_recovery_link_label()}
            aria-describedby={description}
            value={result.url}
            onDismiss={close}
          />
          <Button type="button" className="ui-control" variant="outline" onClick={close}>
            {m.report_copy_recovery_close()}
          </Button>
        </>
      )}
    </div>
  );
}
