import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import type { SearchWindowNavigation } from './search-window';
import { ResultWindowNavigation } from './search-window/navigation';

/** Group addresses are distinct from each work's independent child-release window. */
export function ReleaseWindowControls({
  visit,
  locale,
  cursor,
  next,
  status,
  enabled,
}: {
  visit: SearchWindowNavigation;
  locale: string;
  cursor?: string | undefined;
  next: string | null;
  status: string;
  enabled: boolean;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const number = visit.position.current?.number;
  const preparing = status === 'preparing';
  const retry = m.search_facet_retry({}, options);
  return (
    <ResultWindowNavigation
      visit={visit}
      cursor={cursor}
      next={next}
      enabled={enabled}
      label={m.release_search_pagination({}, options)}
      numbered={
        status === 'ready' && number != null
          ? {
              number,
              page: (value) =>
                m.release_search_window_current({ number: new Intl.NumberFormat(locale).format(value) }, options),
            }
          : undefined
      }
      current={
        number != null
          ? m.release_search_window_current({ number: new Intl.NumberFormat(locale).format(number) }, options)
          : m.release_search_window_address({}, options)
      }
      labels={{
        previous: m.release_search_window_previous({}, options),
        first:
          status === 'ready' && number === 2 && visit.position.previous?.cursor === null
            ? undefined
            : m.release_search_window_first({}, options),
        next: preparing ? retry : m.release_search_continue({}, options),
        limit: m.release_search_window_limit({}, options),
        repeated: m.release_search_window_repeated({}, options),
      }}
      firstOnRepeated
      restart={status === 'restart'}
      retryNext={preparing}
      retryCurrent={status === 'unavailable' ? retry : undefined}
      className={
        status === 'ready' ? 'sticky top-[var(--shell-header-height,4rem)] z-10 bg-background border-y py-1' : ''
      }
      data-release-group-windows
    />
  );
}
