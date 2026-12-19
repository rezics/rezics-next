import { createFileRoute } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { SearchHistoryPage } from '../search/recent';
export const Route = createFileRoute('/search_/history')({
  staticData: { publicCache: false },
  head: () => ({ meta: [{ title: m.search_history() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: SearchHistoryPage,
});
