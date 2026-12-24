import { AccountActionDialog } from '../../../session/account-action-dialog';
import { pillClass } from '../pill-class';
import { BookmarkIcon, LibraryIcon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';

export function WorkLibraryAction({
  href,
  locale,
  title,
  signedIn,
  entry,
}: {
  href: string;
  locale: string;
  title: string;
  signedIn: boolean;
  entry?: 'present' | 'absent' | 'unavailable' | undefined;
}) {
  const options = { locale: locale as Locale };
  const label = m.feed_action_library({}, options);
  const destination = href + (href.includes('?') ? '&' : '?') + 'slot=collections';
  if (!signedIn)
    return (
      <AccountActionDialog
        returnTo={destination}
        action={{ label: m.library_subject_sign_in({}, options), target: title }}
        trigger={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label={`${label}: ${title}`}
            data-slot="feed-library-action"
            className={cn(pillClass, 'h-auto max-w-full whitespace-normal')}
          >
            <BookmarkIcon aria-hidden />
            <span>{label}</span>
          </Button>
        }
      />
    );
  const saved = entry === 'present';
  const action = saved
    ? m.feed_action_in_library({}, options)
    : entry === 'absent'
      ? label
      : m.library_heading({}, options);
  return (
    <a
      href={destination}
      className={cn(
        buttonVariants({ variant: 'secondary', size: 'sm' }),
        pillClass,
        'h-auto max-w-full whitespace-normal',
      )}
      aria-label={`${action}: ${title}`}
      data-slot="feed-library-action"
    >
      {saved || entry === 'absent' ? (
        <BookmarkIcon aria-hidden fill={saved ? 'currentColor' : 'none'} />
      ) : (
        <LibraryIcon aria-hidden />
      )}
      <span>{action}</span>
    </a>
  );
}
