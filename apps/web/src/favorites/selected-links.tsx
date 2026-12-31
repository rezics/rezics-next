import { useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { resourceHref } from '../shell/resource-href';
import type { FavoriteEntry } from './contract';

type Destination = NonNullable<FavoriteEntry['target']>;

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
  const trigger = useRef<HTMLButtonElement>(null);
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
      .flatMap((target) => {
        const href = resourceHref(locale, target, true);
        return href ? [new URL(href, window.location.origin).href] : [];
      })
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
        ref={trigger}
        type="button"
        className="ui-control max-sm:px-2"
        title={label}
        disabled={result === 'pending'}
        onClick={() => void copy()}
      >
        <span aria-live="polite">
          {result === 'copied'
            ? m.favorites_links_copied({ count })
            : count === total
              ? m.favorites_copy_links({ count })
              : label}
        </span>
      </Button>
      <ResponsiveDialog
        open={result === 'manual'}
        onOpenChange={(open) => !open && setResult('idle')}
        title={label}
        description={m.favorites_links_manual()}
        closeLabel={m.library_destination_close()}
        finalFocus={() => trigger.current ?? false}
      >
        {result === 'manual' && current() && (
          <Textarea
            className="min-h-24 max-h-[45dvh] overflow-auto"
            readOnly
            aria-label={label}
            value={links()}
            onFocus={(event) => event.currentTarget.select()}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}
