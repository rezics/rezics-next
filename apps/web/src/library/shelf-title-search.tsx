import { useMemo } from 'react';
import { useRouter } from '@tanstack/react-router';
import { XIcon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { shelfHref, shelfPrefixLimit, type ShelfPresentationIntent, type ShelfSort } from './shelf-params';

export function ShelfTitleSearch({
  view,
  locale,
  direction,
  isCurrent,
}: {
  view: ShelfPresentationIntent;
  locale: string;
  direction: ShelfSort['direction'];
  isCurrent: (() => boolean) | undefined;
}) {
  const router = useRouter({ warn: false });
  const { titlePrefix: query = '', orderBy: _order, direction: _direction, ...base } = view;
  const clear = shelfHref(locale, base);
  const first = shelfHref(locale, { ...base, orderBy: 'title', direction });
  const label = m.library_tracked_entries() + ' · ' + m.library_title_prefix();
  const scopeLabel = m.library_heading();
  const preset = useMemo(
    () => ({
      ...(isCurrent ? { isCurrent } : {}),
      list: {
        label,
        scopeLabel,
        placeholder: m.library_title_prefix(),
        query,
        maxLength: shelfPrefixLimit,
        onSubmit(text: string) {
          if (isCurrent && !isCurrent()) return;
          const href = text ? first + '&' + new URLSearchParams({ titlePrefix: text }) : clear;
          void router.navigate({ href });
        },
      },
    }),
    [router, label, scopeLabel, query, first, clear, isCurrent],
  );
  const mounted = useRegisterHeaderSearchPreset(preset);
  return (
    <>
      {!mounted && (
        <form
          role="search"
          aria-label={label}
          method="get"
          action={first.split('?')[0]}
          className="flex min-w-0 items-center gap-2"
          onSubmit={(event) => {
            if (!router) return;
            event.preventDefault();
            preset.list.onSubmit(String(new FormData(event.currentTarget).get('titlePrefix')).trim());
          }}
        >
          {[...new URL(first, 'https://rezics.local').searchParams].map(([name, value]) => (
            <input type="hidden" key={name} name={name} value={value} />
          ))}
          <Input
            type="search"
            name="titlePrefix"
            maxLength={shelfPrefixLimit}
            aria-label={label}
            autoComplete="off"
            placeholder={m.library_title_prefix()}
            defaultValue={query}
          />
          <Button type="submit">{m.search_submit()}</Button>
        </form>
      )}
      {query && (
        <a
          href={clear}
          className={buttonVariants({
            variant: 'secondary',
            size: 'sm',
            className: 'ui-control-sm h-auto max-w-full gap-2 whitespace-normal py-2 text-start',
          })}
        >
          <span className="sr-only">{m.header_search_clear()} </span>
          <span className="min-w-0 wrap-anywhere">
            {m.library_title_prefix()} <bdi className="font-medium">{query}</bdi>
          </span>
          <XIcon className="size-4 shrink-0" aria-hidden="true" />
        </a>
      )}
    </>
  );
}
