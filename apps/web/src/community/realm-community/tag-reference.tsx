import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { LinkIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { RealmPublicationCategory } from '../contract/visit';
import { realmReadingReturn, realmShelfReturn } from '../realm-reading-return';
import { categories } from './category-presentation';
import { isTagId, tagsHref } from './tag-address';

/** Rebuild shared links from the localized Realm identity alone, without reader state. */
function bareRealmPath(path: string) {
  const [pathname] = path.split(/[?#]/u, 1);
  return pathname && realmReadingReturn(pathname) === pathname ? pathname : undefined;
}

export function TagReference({ id, path, current }: { id: string; path: string; current: () => boolean }) {
  const pathname = bareRealmPath(path);
  if (!pathname || !isTagId(id) || !current()) return null;
  const href = tagsHref(pathname, { tag: id });
  return <CopyRealmLink key={href} href={href} current={current} label={m.rwtaglink_label()} />;
}

export function CategoryReference({
  category,
  path,
  current,
}: {
  category: RealmPublicationCategory;
  path: string;
  current: () => boolean;
}) {
  const pathname = bareRealmPath(path);
  const locale = pathname?.split('/')[1];
  if (!pathname || !locale || !categories.includes(category) || !current()) return null;
  const href = realmShelfReturn({ href: pathname, locale, node: category });
  return href ? <CopyRealmLink key={href} href={href} current={current} label={m.guide_url()} /> : null;
}

function CopyRealmLink({ href, current, label }: { href: string; current: () => boolean; label: string }) {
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
          aria-label={label}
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
