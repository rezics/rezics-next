import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { LinkIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { realmReadingReturn } from '../realm-reading-return';
import { tagId, tagsHref } from './tag-address';

export function TagReference({ id, path, current }: { id: string; path: string; current: () => boolean }) {
  // Validate the bare Realm route before rebuilding the selection from the disclosed Concept alone.
  const [pathname] = path.split(/[?#]/u, 1);
  if (!pathname || realmReadingReturn(pathname) !== pathname || !tagId.test(id) || !current()) return null;
  const href = tagsHref(pathname, { tag: id });
  return <CopyTagLink key={href} href={href} current={current} />;
}

function CopyTagLink({ href, current }: { href: string; current: () => boolean }) {
  const status = useId();
  const [result, setResult] = useState<'pending' | 'copied' | { manual: string } | null>(null);
  const busy = result === 'pending';
  const manual = typeof result === 'object' ? result?.manual : undefined;

  async function copy() {
    if (busy || !current()) return;
    const url = new URL(href, window.location.origin).href;
    setResult('pending');
    try {
      await navigator.clipboard.writeText(url);
      setResult(current() ? 'copied' : null);
    } catch {
      setResult(current() ? { manual: url } : null);
    }
  }

  if (!current()) return null;
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
        aria-busy={busy}
        aria-disabled={busy}
        onClick={() => void copy()}
      >
        <LinkIcon aria-hidden="true" className="size-4" />
        {m.rwtaglink_copy()}
      </Button>
      <span id={status} role="status" className="text-muted-foreground empty:sr-only">
        {result === 'copied' ? m.rwtaglink_copied() : manual ? m.rwtaglink_manual() : null}
      </span>
      {manual ? (
        <Input
          aria-label={m.rwtaglink_label()}
          aria-describedby={status}
          className="min-h-11 basis-full"
          dir="ltr"
          readOnly
          spellCheck={false}
          value={manual}
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => event.currentTarget.select()}
          onCopy={(event) => {
            if (!current()) event.preventDefault();
          }}
        />
      ) : null}
    </div>
  );
}
