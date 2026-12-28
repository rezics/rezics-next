import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { LinkIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { RealmPublicationCategory } from '../contract/visit';
import { realmReadingReturn, realmShelfReturn } from '../realm-reading-return';
import { categories } from './category-presentation';
import { isSubjectType, isSubjectId } from './linked-subject-address';
import { classificationHref } from './managed-address';

/** Rebuild shared links from the localized Realm identity alone, without reader state. */
function bareRealmPath(path: string) {
  const [pathname] = path.split(/[?#]/u, 1);
  return pathname && realmReadingReturn(pathname) === pathname ? pathname : undefined;
}

export function LinkedSubjectReference({
  id,
  type,
  path,
  current,
}: {
  id: string;
  type: string;
  path: string;
  current: () => boolean;
}) {
  const pathname = bareRealmPath(path);
  if (!pathname || !isSubjectId(id) || !isSubjectType(type) || !current()) return null;
  const href = classificationHref(pathname, { subjectId: id, subjectType: type });
  return <CopyRealmLink key={href} href={href} current={current} label={m.realm_linked_copy_label()} />;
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

export function CopyRealmLink({
  href,
  current,
  label,
  compact,
}: {
  href: string;
  current: () => boolean;
  label: string;
  compact?: boolean;
}) {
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
        className="ui-control py-2"
        aria-busy={busy}
        aria-disabled={busy}
        onClick={() => void copy()}
      >
        <LinkIcon aria-hidden="true" className="size-4" />
        <span className={compact ? 'sr-only @lg/discovery:not-sr-only' : undefined}>{m.realm_link_copy()}</span>
      </Button>
      <span id={status} role="status" className="text-muted-foreground empty:sr-only">
        {result === 'copied' ? m.realm_link_copied() : manual ? m.link_copy_manual() : null}
      </span>
      {manual ? (
        <Input
          aria-label={label}
          aria-describedby={status}
          className="basis-full"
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
