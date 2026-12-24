import { useId } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Check, ChevronDown } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import type { DiscoveryKinds } from './discovery';
import { localizedLabel } from './results';
import { discoverySearchHref, type SearchLoaderDeps } from './search-params';

const shortcuts = ['schema:Book', 'account', 'schema:Person'];

/** Direct destinations use only the returned metadata page and bounded selected constraints. */
export function ResultKindNavigation({
  kinds,
  state,
  locale,
  disabled = false,
  hrefForState,
  onNavigate,
}: {
  kinds?: DiscoveryKinds | undefined;
  state: SearchLoaderDeps;
  locale: string;
  disabled?: boolean;
  hrefForState?: ((state: SearchLoaderDeps) => string) | undefined;
  onNavigate?: ((href: string) => void) | undefined;
}) {
  const uid = useId();
  const router = useRouter({ warn: false });
  const selected = state.kinds ?? [];
  const messageLocale = { locale: locale as never };
  const choices = new Map((kinds?.values ?? []).map(({ id, labels }) => [id, localizedLabel(labels, locale)]));
  // Keep the exact address. The applied filter details expose missing directory identities.
  const number = new Intl.NumberFormat(locale);
  for (const [index, id] of [...new Set([...selected, ...choices.keys()])].entries()) {
    const text = choices.get(id)?.text.trim();
    if (!text || (text === id && id.includes(':')))
      choices.set(id, {
        text: `${m.search_constraint_identity_kind_unavailable({}, messageLocale)} · ${number.format(index + 1)}`,
      });
  }
  if (!choices.size) return null;

  // A subject type includes its subtypes. A matching result-kind shortcut narrows it to the exact type.
  const subtypeChoice = state.type && choices.size === 1 && choices.get(state.type)?.lang === locale;
  const ids = [...new Set([...shortcuts.filter((id) => choices.has(id)), ...choices.keys()])];
  // Reserve space for exact selections without moving links already in the first group.
  const direct = [...new Set([...selected, ...ids])].slice(0, 3);
  const other = ids.filter((id) => !direct.includes(id));
  const selectedId = selected.length > 1 ? `${uid}-selected` : undefined;
  const moreId = kinds?.next || selectedId ? `${uid}-more` : undefined;

  function renderLinks(values: (string | undefined)[]) {
    return (
      <ul role="list" className="flex min-w-0 flex-wrap gap-1">
        {values.map((id) => {
          const current = id === undefined ? !selected.length : selected.length === 1 && selected[0] === id;
          const label =
            id === undefined
              ? { text: m.search_kind_navigation_all({}, messageLocale), lang: locale }
              : choices.get(id)!;
          const text = subtypeChoice
            ? id === undefined
              ? m.search_kind_navigation_with_subtypes({}, messageLocale)
              : m.search_kind_navigation_only({ type: label.text }, messageLocale)
            : label.text;
          const next = { ...state, kinds: id === undefined ? undefined : [id], cursor: undefined };
          const href = hrefForState?.(next) ?? discoverySearchHref(locale, next);
          return (
            <li key={id === undefined ? 'all' : `kind:${id}`} className="min-w-0">
              <a
                href={href}
                aria-current={current ? 'page' : undefined}
                aria-disabled={disabled || undefined}
                className={cn(
                  buttonVariants({ variant: current ? 'default' : 'ghost' }),
                  'ui-touch-target h-auto min-h-9 max-w-full px-2 py-1.5 sm:px-3 text-start whitespace-normal aria-disabled:opacity-50',
                )}
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  if (disabled) event.preventDefault();
                  else if (onNavigate || router) {
                    event.preventDefault();
                    if (onNavigate) onNavigate(href);
                    else void router?.navigate({ href });
                  }
                }}
              >
                <span lang={subtypeChoice ? locale : label.lang} className="min-w-0 wrap-anywhere">
                  {text || id}
                </span>
                {current && <Check aria-hidden="true" className="size-4 shrink-0" />}
              </a>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <nav
      aria-labelledby={uid}
      aria-describedby={[selectedId, moreId].filter(Boolean).join(' ') || undefined}
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm"
    >
      <p id={uid} className="sr-only">
        {m.search_result_kinds({}, messageLocale)}
      </p>
      {selectedId && (
        <p id={selectedId} className="w-full wrap-anywhere">
          {m.search_kind_navigation_selected(
            { kinds: selected.map((id) => choices.get(id)?.text || id).join(', ') },
            messageLocale,
          )}
        </p>
      )}
      {renderLinks([undefined, ...ids.filter((id) => direct.includes(id))])}
      {other.length > 0 && (
        <NativeDisclosure
          label={
            <span className="inline-flex max-w-full items-center gap-1">
              {m.rw_search_other_types({}, messageLocale)}
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/disclosure:rotate-180" />
            </span>
          }
        >
          {renderLinks(other)}
        </NativeDisclosure>
      )}
      {moreId && (
        <p id={moreId} className="sr-only">
          {m.search_kind_navigation_more({}, messageLocale)}
        </p>
      )}
    </nav>
  );
}
