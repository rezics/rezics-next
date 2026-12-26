import { useMemo, useState } from 'react';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useRouter } from '@tanstack/react-router';
import { XIcon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { shelfHref, shelfTitleLimit, type ShelfPresentationIntent, type ShelfSort } from './shelf-params';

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
  const {
    titleContains,
    titlePrefix,
    orderBy: _order,
    direction: _direction,
    cursor: _cursor,
    page: _page,
    ...base
  } = view;
  const query = titleContains ?? titlePrefix ?? '';
  const [prefix, setPrefix] = useState(!!titlePrefix);
  const field = prefix ? 'titlePrefix' : 'titleContains';
  const clear = shelfHref(locale, base);
  const first = shelfHref(locale, { ...base, orderBy: 'title', direction });
  const modeLabel = prefix ? m.library_title_prefix() : m.library_title_contains();
  const label = m.library_title_scope() + ' · ' + modeLabel;
  const scopeLabel = m.library_heading();
  const preset = useMemo(
    () => ({
      ...(isCurrent ? { isCurrent } : {}),
      list: {
        label,
        scopeLabel,
        compactPlaceholder: modeLabel,
        spellCheck: false,
        matchControl: (
          <div className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-2 gap-y-1">
            <NativeSelect
              aria-label={m.library_title_mode()}
              className="max-w-full [&>select]:field-sizing-content"
              value={field}
              onChange={(event) => setPrefix(event.currentTarget.value === 'titlePrefix')}
            >
              <NativeSelectOption value="titleContains">{m.library_title_contains()}</NativeSelectOption>
              <NativeSelectOption value="titlePrefix">{m.library_title_prefix()}</NativeSelectOption>
            </NativeSelect>
            <span className="min-w-0 text-sm text-muted-foreground">{m.library_title_scope()}</span>
          </div>
        ),
        onCancelDraft: () => setPrefix(!!titlePrefix),
        query,
        maxLength: shelfTitleLimit,
        onSubmit(text: string) {
          if (isCurrent && !isCurrent()) return;
          if (!text) setPrefix(false);
          const href = text ? first + '&' + new URLSearchParams({ [field]: text }) : clear;
          void router.navigate({ href });
        },
      },
    }),
    [router, label, scopeLabel, modeLabel, field, titlePrefix, query, first, clear, isCurrent],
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
          className="flex min-w-0 flex-wrap items-center gap-2"
          onSubmit={(event) => {
            if (!router) return;
            event.preventDefault();
            preset.list.onSubmit(String(new FormData(event.currentTarget).get(field)).trim());
          }}
        >
          {[...new URL(first, 'https://rezics.local').searchParams].map(([name, value]) => (
            <input type="hidden" key={name} name={name} value={value} />
          ))}
          {preset.list.matchControl}
          <Input
            type="search"
            name={field}
            className="min-w-0 flex-1 basis-40"
            spellCheck={false}
            maxLength={shelfTitleLimit}
            aria-label={label}
            autoComplete="off"
            placeholder={modeLabel}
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
            {titlePrefix ? m.library_title_prefix() : m.library_title_contains()}{' '}
            <bdi className="font-medium">{query}</bdi>
          </span>
          <XIcon className="size-4 shrink-0" aria-hidden="true" />
        </a>
      )}
    </>
  );
}
