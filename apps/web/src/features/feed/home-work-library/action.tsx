import { createContext } from 'react';
import { isAssetShelf } from '../../../library/asset-shelf';
import { AccountActionDialog } from '../../../session/account-action-dialog';
import { pillClass } from '../pill-class';
import { LibraryIcon } from 'lucide-react';
import { metaText } from '@rezics/ui/meta-line';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';

// Type lists need the Home visitor's sign-in state, never its private facts.
export const CatalogueLibrarySignedIn = createContext<boolean | undefined>(undefined);

export function WorkLibraryAction({
  href,
  locale,
  title,
  subjectType,
  signedIn,
  entry,
  shelf,
}: {
  href: string;
  locale: string;
  title: string;
  subjectType?: string;
  signedIn: boolean;
  entry?: 'present' | 'absent' | 'unavailable' | undefined;
  shelf?: { options: string; target?: string | undefined; choose?: string | undefined } | undefined;
}) {
  const options = { locale: locale as Locale };
  const asset = isAssetShelf(subjectType);
  const label = asset ? m.library_subject_sign_in({}, options) : (shelf?.choose ?? m.feed_action_library({}, options));
  const destination = href + (href.includes('?') ? '&' : '?') + 'slot=collections';
  const actionClass = cn(
    pillClass,
    'h-auto max-w-full whitespace-normal',
    shelf &&
      'scroll-mt-[calc(var(--shell-header-height,0px)+1rem)] scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)]',
  );
  if (!signedIn)
    return (
      <AccountActionDialog
        returnTo={destination}
        action={{
          label: shelf?.choose ? m.library_sign_in({}, options) : m.library_subject_sign_in({}, options),
          target: title,
        }}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${label}: ${title}`}
            data-slot="feed-library-action"
            className={actionClass}
          >
            <LibraryIcon aria-hidden />
            <span>{label}</span>
          </Button>
        }
      />
    );
  const saved = entry === 'present';
  const status = asset
    ? m.library_asset_library({}, options)
    : saved
      ? m.feed_action_in_library({}, options)
      : entry === 'absent'
        ? label
        : (shelf?.options ?? m.library_heading({}, options));
  const action = metaText([shelf?.target, status]);
  return (
    <a
      href={destination}
      className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), actionClass)}
      aria-label={`${action}: ${title}`}
      data-slot="feed-library-action"
    >
      <LibraryIcon aria-hidden />
      <span className={shelf?.target ? 'text-center text-balance' : undefined}>{action}</span>
    </a>
  );
}
