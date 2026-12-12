import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { threadLocation } from '../threads/thread-href';
import type { FavoriteEntry } from './contract';

type Destination = Pick<NonNullable<FavoriteEntry['target']>, 'threadId' | 'postId'>;

// The caller remounts this control when the selection changes. Keep no clipboard text on the visit.
export function SelectedFavoriteLinks({
  targets,
  total,
  current,
}: {
  targets: Destination[];
  total: number;
  current: () => boolean;
}) {
  const [result, setResult] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle');
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  function links() {
    const locale = getLocale();
    return targets
      .map(({ threadId, postId }) =>
        new URL(threadLocation(locale, { id: threadId }, undefined, postId ?? undefined), window.location.origin).href,
      )
      .join('\n');
  }

  async function copy() {
    if (!active.current || !current() || result === 'pending') return;
    setResult('pending');
    try {
      await navigator.clipboard.writeText(links());
      if (active.current && current()) setResult('copied');
    } catch {
      if (active.current && current()) setResult('manual');
    }
  }

  const count = targets.length;
  const label = m.favorites_links_copy({ count, total });
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 max-w-full whitespace-normal sm:min-h-9"
        disabled={result === 'pending'}
        onClick={() => void copy()}
      >
        {label}
      </Button>
      {result === 'copied' && <p role="status">{m.favorites_links_copied({ count })}</p>}
      {result === 'manual' && (
        <div className="w-full space-y-1">
          <p role="alert">{m.favorites_links_manual()}</p>
          <Textarea readOnly aria-label={label} value={links()} onFocus={(event) => event.currentTarget.select()} />
        </div>
      )}
    </>
  );
}
