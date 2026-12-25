import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { catalogueEntries } from './catalogue-entry';
import { literaryCurrentVisitSearch, parseLiteraryCurrentVisit } from './literary-current-visit';
import { isLiteraryType } from './literary-profile';

export function literaryProfileEntry({
  id,
  label,
  type,
  locale,
  context,
  realm,
  source,
}: {
  id?: string;
  label?: string;
  type?: string;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  source?: string | undefined;
}) {
  if (type && !isLiteraryType(type)) return;
  const entry = catalogueEntries.literary({ id, label, locale });
  if (id && type && isLiteraryType(type) && (context || realm || source)) {
    if (!context || !source) return { ...entry, href: entry.href + '?invalid=1' };
    const search = literaryCurrentVisitSearch({ context, type, source, ...(realm ? { realm } : {}) });
    // Never silently reinterpret an oversized selected visit as a direct Global visit.
    entry.href += parseLiteraryCurrentVisit(search, id, locale).kind === 'visit' ? search : '?invalid=1';
  }
  return entry;
}

export function LiteraryProfileEntry(props: Parameters<typeof literaryProfileEntry>[0]) {
  const entry = literaryProfileEntry(props);
  if (!entry) return null;
  return (
    <a
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'ui-control-sm shrink text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      )}
      href={entry.href}
    >
      {entry.label}
    </a>
  );
}
