import { expect, test } from 'bun:test';
import { Route } from '../src/routes/search';
import { parseSearch } from '../src/router-search';
import { searchPageHref } from '../src/search/search-address';
import { searchUrlIntake } from '../src/search/search-params';

test('Search owns the submitted address, including reload and repair of invalid fields', () => {
  expect(Route.options.beforeLoad).toBeUndefined();
  expect(Route.options.component).toBeDefined();
  expect(Route.options.staticData?.publicCache).toBe(false);
  for (const locale of ['ja', 'zh-Hant']) {
    for (const suffix of [
      '',
      '?q=A%2BB+%26+C%23&language=ja&language=en&cursor=a%2Fb%3D',
      '?q=%E6%9C%AC&condition=%7Bbad',
    ]) {
      const href = searchPageHref(locale, suffix);
      expect(href).toBe(`/${locale}/search${suffix}`);
      const intake = searchUrlIntake(parseSearch(suffix), suffix, href);
      if (suffix.includes('condition=')) expect(intake.kind).toBe('invalid');
      else if (suffix)
        expect(intake).toMatchObject({
          kind: 'ready',
          request: { query: 'A+B & C#', languages: ['ja', 'en'], cursor: 'a/b=' },
        });
      else expect(intake).toMatchObject({ kind: 'ready', request: { query: '' } });
    }
  }
});
