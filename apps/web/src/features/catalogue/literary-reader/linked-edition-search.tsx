import { useRouter } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { discoverySearchHref } from '../../../search/search-params';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { literaryStyle } from './style';

/** The Work visit keeps its own cursor and return route. Search starts a new Edition population. */
export function LinkedEditionSearch({ work, title, locale }: { work: string; title: string; locale: Locale }) {
  const router = useRouter({ warn: false });
  const root = useRef<HTMLDivElement>(null);
  const owner = `edition-search:${work}`;
  useEffect(() => {
    if (router && root.current) restoreHistoryReturnFocus(router, 'book-directory', root.current, owner);
  }, [owner, router]);
  const href = discoverySearchHref(locale, {
    type: 'bf:Instance',
    query: '',
    facets: { 'schema:exampleOfWork': [work] },
    sort: undefined,
    cursor: undefined,
  });
  return (
    <div ref={root} className="min-w-0">
      <a
        className={literaryStyle.link}
        href={href}
        data-history-return-key={work}
        onClick={(event) => {
          if (router) rememberHistoryReturnFocus(router, 'book-directory', event, owner);
        }}
      >
        <Search aria-hidden="true" />
        <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">
          {m.literary_edition_search({ title }, { locale })}
        </span>
      </a>
      <p className={literaryStyle.muted}>{m.literary_edition_search_scope({}, { locale })}</p>
    </div>
  );
}
