import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

/** Labelled adjacent links also carry their number when the route knows its position. */
export function visitedPageName(target: number | 'next' | 'previous' | 'first', options?: { locale: Locale }) {
  const labels =
    target === 'next'
      ? [m.search_window_next({}, options), m.prq_next({}, options)]
      : target === 'previous'
        ? [m.search_window_previous({}, options), m.prq_previous({}, options)]
        : target === 'first'
          ? [m.library_collections_first_page({}, options), m.library_window_number({ page: 1 }, options)]
          : [m.library_window_number({ page: target }, options)];
  return (name: string) => {
    const parts = name.split(' · ');
    return parts.length > 1 && labels.some((label) => parts.slice(0, -1).includes(label));
  };
}
