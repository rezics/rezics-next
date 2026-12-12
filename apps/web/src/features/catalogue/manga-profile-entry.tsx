import type { MangaPublicOrigin } from './manga-public-visit';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { catalogueEntries } from './catalogue-entry';

export function MangaProfileEntry(props: {
  id?: string;
  label?: string;
  locale: string;
  origin?: MangaPublicOrigin | undefined;
}) {
  const entry = catalogueEntries.manga(props);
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
