import { expect, mock, test } from 'bun:test';
import { chromium } from 'playwright';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import { UI_LOCALES, type CompositionDocument } from '@rezics/composition';
import { createFakeKernelFetch } from '../src/kernel/fake';
import fixtures from '../src/kernel/fixtures.json';
import { staticZoneHomeFake, staticZoneOwnerFake } from '../src/kernel/fixtures/static-zones';
import type { RoutePageData } from '../src/features/pages/route';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { RoutePage } = await import('../src/features/pages/route');
const { readZonePageForRoute } = await import('../src/zones/zone-read');
const { ZoneShell, ZoneReadBoundary } = await import('../src/zones/zone-shell');
const { ZonePageSurface } = await import('../src/zones/zone-page-surface');

const messages = {
  unknown: 'Unknown',
  none: 'None',
  unlabelled: 'Untitled',
  sources: 'Sources',
  aliases: 'Aliases',
  search: 'Search',
};

function fakeClient() {
  const requests: Request[] = [];
  const local = createFakeKernelFetch(fixtures);
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request.clone());
      return local(request);
    }) as typeof fetch,
  });
  return { client, requests };
}

test('static Zone documents render through the common renderer with localized, keyboard reachable navigation', async () => {
  for (const locale of UI_LOCALES) {
    for (const route of ['', 'guide']) {
      const { client, requests } = fakeClient();
      const outcome = await readZonePageForRoute(client, { id: staticZoneHomeFake.zone.id, locale, target: { route } });
      expect(outcome.kind).toBe('page');
      if (outcome.kind !== 'page') throw new Error('Expected a configured static page');
      const { zone, document } = outcome.page;
      const html = renderToStaticMarkup(
        createElement(ZoneShell, {
          zone,
          locale,
          route,
          children: createElement(ZonePageSurface, {
            zone,
            document: document as CompositionDocument,
            children: (merged) =>
              createElement(RoutePage, {
                page: { ...outcome.page, route, document: merged } as RoutePageData,
                locale,
                heading: zone.labels[locale]!,
                messages,
                renderJsonLd: false,
              }),
          }),
        }),
      );
      expect(html).toContain(staticZoneHomeFake.zone.labels[locale]);
      expect(html).toContain('data-zone-shell');
      expect(html).toContain(`href="/${locale}"`);
      expect(html).toContain(`href="/${locale}/zones"`);
      expect(html).toContain('data-zone-page');
      expect(html).toContain(`href="/${locale}/zones/${zone.id}${route ? '/guide' : ''}" aria-current="page"`);
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).toContain(route ? 'data-density="comfortable"' : 'data-density="compact"');
      expect(html).toContain(route ? 'data-radius="md"' : 'data-radius="sm"');
      if (!route) expect(html).toContain(`href="/${locale}/subjects/`);
      expect(html).not.toMatch(/<style|<input|saved scope|mount collection|empty results|complete results/i);
      expect(requests).toHaveLength(1);
      expect(new URL(requests[0]!.url).pathname).toBe(`/v1/zones/${zone.id}:readPage`);
      expect(await requests[0]!.json()).toEqual({ target: { route }, languages: [locale] });
    }
  }
});

test('a Zone can open a separately configured page and return to the same home at phone width', async () => {
  const { client, requests } = fakeClient();
  const id = staticZoneHomeFake.zone.id;
  const base = '/en/zones/' + id;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    await page.route('https://zone.example.test/**', async (intercept) => {
      const path = new URL(intercept.request().url()).pathname;
      const route = path === base ? '' : path === base + '/guide' ? 'guide' : undefined;
      if (route === undefined) return intercept.fulfill({ status: 404 });
      const outcome = await readZonePageForRoute(client, { id, locale: 'en', target: { route } });
      if (outcome.kind !== 'page') return intercept.fulfill({ status: 404 });
      return intercept.fulfill({
        contentType: 'text/html',
        body: renderToStaticMarkup(
          createElement(ZoneShell, {
            zone: outcome.page.zone,
            route,
            locale: 'en',
            children: createElement('h1', null, route ? 'Configured detail' : 'Catalogue index'),
          }),
        ),
      });
    });
    await page.goto('https://zone.example.test' + base);
    expect(await page.getByRole('heading', { name: 'Catalogue index' }).isVisible()).toBe(true);
    const menu = page.locator('[data-shell-secondary-navigation]');
    await menu.locator(':scope > details > summary').press('Enter');
    await menu.getByRole('link', { name: 'Guide' }).press('Enter');
    expect(new URL(page.url()).pathname).toBe(base + '/guide');
    expect(await page.getByRole('heading', { name: 'Configured detail' }).isVisible()).toBe(true);
    const home = page.locator('[data-zone-masthead] a[data-zone-header-title]');
    expect(await home.getAttribute('href')).toBe(base);
    await home.press('Enter');
    expect(new URL(page.url()).pathname).toBe(base);
    expect(await page.getByRole('heading', { name: 'Catalogue index' }).isVisible()).toBe(true);
    expect(requests.map((request) => new URL(request.url).pathname)).toEqual(
      Array(3).fill('/v1/zones/' + id + ':readPage'),
    );
    expect(await Promise.all(requests.map(async (request) => (await request.json()).target.route))).toEqual([
      '',
      'guide',
      '',
    ]);
  } finally {
    await browser.close();
  }
});

test('the admitted Zone shell does not restore a withheld home or missing navigation ancestor', () => {
  const { zone } = staticZoneHomeFake;
  const base = '/en/zones/' + zone.id;
  const html = renderToStaticMarkup(
    createElement(ZoneShell, {
      zone: { ...zone, navigation: [{ route: 'guide/visible' }] },
      locale: 'en',
      route: 'guide/visible',
      children: createElement('p', null, 'Still visible'),
    }),
  );
  expect(html).toContain('href="' + base + '/guide/visible" aria-current="page"');
  expect(html).not.toContain('href="' + base + '"');
  expect(html).not.toContain('href="' + base + '/guide"');
  expect(html).toContain('Still visible');
});

test('private, unknown and source targets stay concealed at the fake route-loader boundary', async () => {
  const { client } = fakeClient();
  for (const id of [staticZoneOwnerFake.zone.id, '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5eff']) {
    expect(await readZonePageForRoute(client, { id, locale: 'en', target: { route: '' } })).toEqual({
      kind: 'missing',
    });
  }
  expect(
    await readZonePageForRoute(client, {
      id: staticZoneHomeFake.zone.id,
      locale: 'en',
      target: { route: 'not-configured' },
    }),
  ).toEqual({ kind: 'missing' });
  expect(
    await readZonePageForRoute(client, {
      id: staticZoneHomeFake.zone.id,
      locale: 'en',
      target: { subject: fixtures.subjects[0]!.id },
    }),
  ).toEqual({ kind: 'missing' });
  const owner = await readZonePageForRoute(
    client,
    { id: staticZoneOwnerFake.zone.id, locale: 'en', target: { route: '' } },
    { authorization: 'Bearer fake-zone-owner' },
  );
  expect(owner.kind).toBe('page');
  expect(
    await readZonePageForRoute(client, { id: staticZoneOwnerFake.zone.id, locale: 'en', target: { route: '' } }),
  ).toEqual({ kind: 'missing' });
});

test('missing and unavailable boundaries render no previous static page or false empty-result claim', () => {
  for (const initial of [{ kind: 'missing' }, { kind: 'unavailable', retryAfter: '1' }] as const) {
    const html = renderToStaticMarkup(
      createElement(ZoneReadBoundary, {
        initial,
        request: { id: staticZoneHomeFake.zone.id, locale: 'en', target: { route: '' } },
        children: () => createElement('p', null, 'PREVIOUS-AUTHORIZED-CONTENT'),
      }),
    );
    expect(html).not.toContain('PREVIOUS-AUTHORIZED-CONTENT');
    expect(html).not.toContain('data-zone-shell');
    expect(html).not.toContain('Reset filters and tabs');
    expect(html).not.toMatch(/empty results|complete results|Preparing this Zone page/i);
  }
});

test('a failed configured selection can be cleared without naming the Zone or its withdrawn term', () => {
  const id = staticZoneHomeFake.zone.id;
  const request = {
    id,
    locale: 'en',
    target: { route: 'guide' },
    selection: { tabs: { group: 'retired-list' } },
    cursor: 'previous-window',
  };
  for (const initial of [{ kind: 'missing' }, { kind: 'error' }, { kind: 'unavailable', retryAfter: '1' }] as const) {
    const html = renderToStaticMarkup(
      createElement(ZoneReadBoundary, {
        initial,
        request,
        children: () => createElement('p', null, 'PREVIOUS-CONTENT'),
      }),
    );
    expect(html.includes('href="?"')).toBe(initial.kind !== 'unavailable');
    expect(html).not.toContain(id);
    expect(html).not.toMatch(/retired-list|previous-window|PREVIOUS-CONTENT|data-zone-shell/);
  }
});
