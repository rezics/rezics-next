import { Input } from '@rezics/ui/shadcn/input';
import { ListToolbar } from '@rezics/ui/toolbar';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

export function matchingTitles<T extends { title?: string | undefined }>(
  items: readonly T[],
  filter: string,
  locale: Locale,
) {
  const normalize = (value: string) => value.trim().normalize().toLocaleLowerCase(locale);
  const query = normalize(filter);
  return query ? items.filter((item) => normalize(item.title ?? '').includes(query)) : items;
}

export function ManuscriptFilter({
  value,
  change,
  locale,
  shown,
  total,
}: {
  value: string;
  change: (value: string) => void;
  locale: Locale;
  shown: number;
  total: number;
}) {
  const options = { locale };
  const label = m.settings_watches_filter_title({}, options);
  return (
    <ListToolbar
      label={label}
      scopeClassName="grow max-w-sm"
      scope={
        <Input
          type="search"
          autoComplete="off"
          spellCheck={false}
          aria-label={label}
          placeholder={label}
          value={value}
          maxLength={512}
          onChange={(event) => change(event.currentTarget.value)}
        />
      }
      filters={
        total > 0 &&
        value.trim() && (
          <p role="status" className="studio-help">
            {shown
              ? m.settings_watches_filter_count({ shown, total }, options)
              : m.settings_watches_filter_empty({}, options)}
          </p>
        )
      }
    />
  );
}
