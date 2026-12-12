import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { homeFeedViewer, loadPublicHomeFeed } from '../src/features/pages/home-feed-read';
import { homeJsonLd } from '../src/features/pages/jsonld.ts';
import { createRecordedKernelFetch } from '../src/kernel/fake.ts';
import { pageHead } from '../src/shell/head.ts';

const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;
const origin = 'https://rezics.example';

test('the home page publishes localized site metadata and one WebSite graph', async () => {
  for (const locale of locales) {
    const messages = (await Bun.file(new URL(`../messages/${locale}.json`, import.meta.url)).json()) as Record<
      string,
      string
    >;
    const graph = homeJsonLd({ origin, locale });
    const head = pageHead(
      { description: messages.home_meta_description!, jsonLd: graph },
      { origin, locale, path: '/' },
    );

    expect(head.meta).toContainEqual({ title: 'REZICS' });
    expect(head.meta).toContainEqual({ name: 'description', content: messages.home_meta_description });
    expect(head.meta).toContainEqual({ property: 'og:image', content: `${origin}/cards/default.png` });
    expect(head.scripts).toHaveLength(1);

    const website = JSON.parse(head.scripts[0]!.children) as Record<string, unknown>;
    expect(website).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'REZICS',
      alternateName: 'rezics.com',
      url: `${origin}/${locale}`,
      inLanguage: locale,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/${locale}/search?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    });
  }
});

test('only a signed-in viewer can start a private Home stream', () => {
  expect(homeFeedViewer({ state: 'signed-out', subject: 'viewer', csrfToken: 'csrf' })).toBeNull();
  expect(homeFeedViewer({ state: 'unknown', subject: 'viewer', csrfToken: 'csrf' })).toBeNull();
  expect(homeFeedViewer({ state: 'signed-in', subject: 'viewer', csrfToken: 'csrf' })).toMatchObject({
    subject: 'viewer',
  });
});

test('the server home read is anonymous and a signed-out home does not start Continue', async () => {
  const calls: string[] = [];
  const fake = createRecordedKernelFetch({});
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      expect(request.headers.has('authorization')).toBe(false);
      calls.push(`${request.method} ${new URL(request.url).pathname}`);
      return fake(input, init);
    }) as typeof fetch,
  });

  const result = await loadPublicHomeFeed(client);
  expect(result.state).toBe('ready');
  if (result.state !== 'ready') throw new Error('Expected public feed');
  expect(result.page.feedItems.every((item) => item.source === 'discovery')).toBe(true);
  expect(result.page.sources).toMatchObject({ following: 'not_requested', continue: 'not_requested' });
  expect(calls).toEqual(['GET /v1/feedItems']);
});
