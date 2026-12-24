import { createFileRoute } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { searchParams } from '../search/search-params';
import { SearchVisit } from '../search/search-visit';

export const Route = createFileRoute('/search')({
  staticData: { publicCache: false, readingWindowSearch: /^cursor$/ },
  ssr: false,
  head: () => ({ meta: [{ title: m.search_page_title() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  validateSearch: searchParams,
  component: SearchVisit,
});
