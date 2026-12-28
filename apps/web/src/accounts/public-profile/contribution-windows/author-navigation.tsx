import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ListToolbar } from '@rezics/ui/toolbar';
import { useRouter } from '@tanstack/react-router';
import { ArrowDownUp } from 'lucide-react';
import type { ComponentPropsWithoutRef } from 'react';
import { m } from '../../../paraglide/messages.js';
import { isLocale } from '../../../paraglide/runtime.js';

/** Profile and Realm callers supply the first page for each order within their own author scope. */
export function AuthorOrder({
  locale,
  oldest,
  destination,
}: {
  locale: string;
  oldest: boolean;
  destination: (oldest: boolean) => string;
}) {
  const options = { locale: isLocale(locale) ? locale : 'en' };
  const label = m.profile_activity_created({}, options);
  return (
    <ListToolbar
      label={m.search_sort_label({}, options)}
      className="gap-x-2 text-sm"
      sort={
        <nav aria-label={label} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ArrowDownUp aria-hidden className="size-4" />
            {label}
          </span>
          {[false, true].map((value) => (
            <ContributionLink
              key={String(value)}
              href={destination(value)}
              aria-current={value === oldest ? 'page' : undefined}
              className={buttonVariants({
                variant: value === oldest ? 'secondary' : 'ghost',
                size: 'sm',
                className: 'ui-control-sm',
              })}
            >
              {value ? m.library_sort_oldest({}, options) : m.library_sort_newest({}, options)}
            </ContributionLink>
          ))}
        </nav>
      }
    />
  );
}

/** Use the same complete public address for native link actions and in-app history. */
export function ContributionLink({
  href,
  onClick,
  ...props
}: Pick<ComponentPropsWithoutRef<'a'>, 'children' | 'className' | 'aria-current' | 'rel' | 'onClick'> & {
  href: string;
}) {
  const router = useRouter({ warn: false });
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        onClick?.(event);
        if (!router || event.defaultPrevented) return;
        event.preventDefault();
        router.history.push(href);
      }}
    />
  );
}
