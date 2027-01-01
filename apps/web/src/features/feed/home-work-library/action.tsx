import { createContext } from 'react';
import { BookPlus, LibraryIcon } from 'lucide-react';
import { metaText } from '@rezics/ui/meta-line';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { isAssetShelf } from '../../../library/asset-shelf';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { readerStateText } from '../../../shell/reader-facts';
import { isBookShelf } from './catalogue';
import { pillClass } from '../pill-class';

// Type lists need the Home visitor's sign-in state, never its private facts.
export const CatalogueLibrarySignedIn = createContext<boolean | undefined>(undefined);

/** A missing row is unknown. Only an explicit absence can offer to add a book. */
export type WorkShelfEntry =
  | { state: 'present'; entryState: string | null }
  | { state: 'absent' | 'unavailable' | 'pending' };

export { isBookShelf };

export function WorkLibraryAction({
  href,
  locale,
  title,
  subjectType,
  signedIn,
  entry,
  shelf,
  compact,
}: {
  href: string;
  locale: string;
  title: string;
  subjectType?: string;
  signedIn: boolean;
  entry?: WorkShelfEntry | undefined;
  compact?: boolean;
  shelf?: { options: string; target?: string | undefined; choose?: string | undefined } | undefined;
}) {
  if (!signedIn) return null;
  const options = { locale: locale as Locale };
  const destination = href + (href.includes('?') ? '&' : '?') + 'slot=collections';
  const saved = entry?.state === 'present';
  if (subjectType === 'schema:VideoGame' && compact) {
    if (entry?.state === 'pending') return <span hidden data-shelf-pending />;
    const label = saved && entry.entryState ? readerStateText(subjectType, entry.entryState, locale) : null;
    if (!label && entry?.state !== 'absent')
      return (
        <span className="max-w-28 text-xs text-balance text-muted-foreground" data-shelf-unknown>
          {m.search_shelf_unknown({}, options)}
        </span>
      );
    const command = label || m.feed_action_library({}, options);
    return (
      <a
        href={destination}
        data-slot="feed-library-action"
        aria-label={metaText([command, title])}
        title={command}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          'ui-touch-target relative z-10 shrink-0 text-muted-foreground hover:text-foreground',
          label && 'h-auto min-h-8 w-auto max-w-28 px-1 text-xs font-normal text-balance whitespace-normal',
        )}
      >
        {label || <LibraryIcon aria-hidden />}
      </a>
    );
  }
  if (isBookShelf(subjectType)) {
    if (entry?.state === 'pending') return <span hidden data-shelf-pending />;
    const state = saved && entry.entryState ? readerStateText(subjectType, entry.entryState, locale) : null;
    if (!state && entry?.state !== 'absent') return null;
    const command = saved
      ? m.feed_action_in_library({}, options)
      : (shelf?.choose ?? m.feed_action_library({}, options));
    const label = metaText([shelf?.target, command, state]);
    return (
      <a
        href={destination}
        data-slot="feed-library-action"
        aria-label={`${label}: ${title}`}
        title={label}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          'ui-touch-target relative z-10 shrink-0 text-muted-foreground hover:text-foreground',
          state && 'h-auto min-h-8 w-auto px-1 text-center text-xs font-normal text-balance whitespace-normal',
        )}
      >
        {state ? <span className="@max-[23rem]/content-item:max-w-16">{state}</span> : <BookPlus aria-hidden />}
      </a>
    );
  }
  const status = isAssetShelf(subjectType)
    ? m.library_asset_library({}, options)
    : saved
      ? m.feed_action_in_library({}, options)
      : entry?.state === 'absent'
        ? m.feed_action_library({}, options)
        : (shelf?.options ?? m.library_heading({}, options));
  const action = metaText([shelf?.target, status]);
  if (compact)
    return (
      <a
        href={destination}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          'ui-touch-target relative z-10 shrink-0 text-muted-foreground hover:text-foreground',
        )}
        aria-label={`${action}: ${title}`}
        title={action}
        data-slot="feed-library-action"
      >
        <LibraryIcon aria-hidden />
      </a>
    );
  return (
    <a
      href={destination}
      className={cn(
        buttonVariants({ variant: 'ghost', size: 'sm' }),
        pillClass,
        'h-auto max-w-full whitespace-normal',
        shelf &&
          'scroll-mt-[calc(var(--shell-header-height,0px)+1rem)] scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)]',
      )}
      aria-label={`${action}: ${title}`}
      data-slot="feed-library-action"
    >
      <LibraryIcon aria-hidden />
      <span className={shelf?.target ? 'text-center text-balance' : undefined}>{action}</span>
    </a>
  );
}
