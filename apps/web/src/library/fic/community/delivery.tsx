import { control } from '../visit';
import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState } from 'react';
import { getLocale } from '../../../paraglide/runtime.js';
import { csrfHeaders } from '../../../session/browser-state';
import { publishFic, type Change, type Result } from './actions';
import type { Copy } from './copy';

export type Delivery = {
  viewer: string;
  labels: Copy;
  isCurrent: () => boolean;
  cancel: () => void;
  sent: (postId: string) => void;
};

export function Confirm({
  viewer,
  labels,
  isCurrent,
  cancel,
  sent,
  change,
  refresh,
}: Delivery & {
  change: Change;
  refresh: () => void;
}) {
  const [intent] = useState(() => ({ viewer, locale: getLocale(), key: crypto.randomUUID(), change }));
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Exclude<Result, { ok: true }>['reason']>();
  async function send() {
    if (pending.current || !isCurrent()) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await publishFic({ data: intent, headers: csrfHeaders() });
      if (!isCurrent()) return;
      if (result.ok) sent(result.postId);
      else setError(result.reason);
    } catch {
      if (isCurrent()) setError('retry');
    } finally {
      pending.current = false;
      if (isCurrent()) setBusy(false);
    }
  }
  const deleting = change.action === 'withdraw';
  const stale = error === 'changed' || error === 'unavailable';
  return (
    <div className="space-y-2" aria-busy={busy}>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error === 'retry' ? labels.retrySend : labels[error]}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {stale ? (
          <Button type="button" className={control} disabled={busy} onClick={refresh}>
            {labels.retry}
          </Button>
        ) : (
          error !== 'invalid' && (
            <Button
              type="button"
              className={control}
              disabled={busy}
              variant={deleting ? 'destructive' : 'default'}
              onClick={() => void send()}
            >
              {error ? labels.retry : deleting ? labels.withdraw : labels.post}
            </Button>
          )
        )}
        <Button
          type="button"
          className={control}
          disabled={busy}
          variant="outline"
          onClick={error === 'retry' ? refresh : cancel}
        >
          {deleting || error === 'retry' ? labels.cancel : labels.back}
        </Button>
      </div>
    </div>
  );
}
