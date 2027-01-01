import type { PageQueryFor, PageResultFor } from '@rezics/blog';
import type { BlogClient } from '@rezics/client/blog';
import type { Locale } from '../../paraglide/runtime.js';
import type { BrowserSession } from '../../session';

export type BlogSearch = Omit<PageQueryFor<'entries'>, 'op' | 'pageId' | 'export' | 'limit'>;
export type BlogPrivateProps = {
  api: BlogClient;
  locale: Locale;
  subject: string;
};

export type BlogReaderProps = {
  api: BlogClient;
  locale: Locale;
  subject: string | null;
  state: BrowserSession['state'];
  visit: 'blog' | 'page';
  data: PageResultFor<'entries' | 'entry'>;
  listingRoute?: { owner: string; move: (href: string, replace: boolean) => void };
  search: BlogSearch;
};
