import { expect, test } from 'bun:test';
import { isRedirect } from '@tanstack/react-router';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';
import { Route } from '../src/routes/search';
import { parseSearch } from '../src/router-search';
import { searchOverlayAt } from '../src/search/search-overlay-address';
import { searchUrlIntake } from '../src/search/search-params';

test('legacy Search hands the exact authored query and filter intent to localized Home', async () => {
  const previous = getLocale();
  const enter = Route.options.beforeLoad!;
  try {
    for (const locale of ['ja', 'zh-Hant'] as const) {
      setLocale(locale, { reload: false });
      for (const [suffix, fragment] of [
        ['', '#search'],
        ['?q=A%2BB+%26+C%23&language=ja&language=en&cursor=a%2Fb%3D', '#search'],
        ['?q=%E6%9C%AC&condition=%7Bbad#search-filters', '#search-filters'],
      ] as const) {
        const publicHref = `/${locale}/search${suffix}`;
        const search = new URL(publicHref, 'https://site.test').search;
        let result: unknown;
        try {
          await enter({ location: { publicHref } } as Parameters<typeof enter>[0]);
        } catch (error) {
          result = error;
        }
        if (!isRedirect(result)) throw new Error('Expected a Search redirect');
        const href = `/${locale}${fragment}${search}`;
        expect(result.options).toMatchObject({ statusCode: 307, href });
        const address = searchOverlayAt(href)!;
        expect(address.filters).toBe(fragment === '#search-filters');
        const intake = searchUrlIntake(parseSearch(address.search), address.search, href);
        if (address.filters) {
          expect(intake.kind).toBe('invalid');
        } else if (search) {
          expect(intake).toMatchObject({
            kind: 'ready',
            request: { query: 'A+B & C#', languages: ['ja', 'en'], cursor: 'a/b=' },
          });
        } else expect(intake).toMatchObject({ kind: 'ready', request: { query: '' } });
      }
    }
  } finally {
    setLocale(previous, { reload: false });
  }
});
