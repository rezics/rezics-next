import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from 'playwright';
import { createKernelClient } from '@rezics/client';
import {
  planReads,
  platformRegistry,
  validateZoneConfiguration,
  walkStructuralContent,
  type CompositionDocument,
} from '@rezics/composition';
import { createFakeKernelFetch } from '../src/kernel/fake';
import fixtures from '../src/kernel/fixtures.json';
import { exploreZonePreviewId, exploreZonePreviewPath } from '../src/kernel/fake/zone-explore';
import { exploreZoneConfiguration } from '../src/zones/examples/explore';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { readZonePageForRoute } = await import('../src/zones/zone-read');
const { ZoneShell, ZonePageSurface } = await import('../src/zones/zone-shell');
const { RoutePage } = await import('../src/features/pages/route');
const { zoneEditorFixture } = await import('../src/features/zones/editor/fixture');
const { ZoneEditorSession } = await import('../src/features/zones/editor/model');
const { editorConfig } = await import('../src/features/pages/editor-config');

const messages = {
  unknown: 'Unknown',
  none: 'None',
  unlabelled: 'Untitled',
  sources: 'Sources',
  aliases: 'Aliases',
  search: 'Search',
};
const pages = new Set(['', 'communities', 'works']);

test('Explore is ordinary valid Zone configuration, with explicit existing destinations and zero planned source reads', () => {
  const configuration = exploreZoneConfiguration();
  expect(validateZoneConfiguration(platformRegistry, configuration, { filters: new Set() })).toEqual([]);
  expect(new Set(configuration.pages.map(({ route }) => route))).toEqual(pages);
  expect(configuration.scope).toEqual([]);
  configuration.labels.en = 'Other Zone';
  expect(exploreZoneConfiguration().labels.en).toBe('Explore');
  const destinations = new Set();
  for (const { document } of configuration.pages) {
    expect(planReads(platformRegistry, document, { subject: null }).reads).toEqual({});
    const content = Array.from(walkStructuralContent(platformRegistry, document.content));
    expect(content.filter((node) => node.type === 'Heading' && node.props.level === 1)).toHaveLength(1);
    expect(content.some((node) => node.type === 'SearchBox')).toBe(false);
    for (const { props } of content.filter((node) => node.type === 'LinkGrid'))
      for (const { href } of props.links as { href: string }[]) destinations.add(href);
  }
  expect(destinations).toEqual(
    new Set(['/books', '/catalogue/manga', '/catalogue/game', '/catalogue/screen', '/catalogue/people', '/realms']),
  );
});

test('the standard editor includes Section with an optional local route and native localized title', () => {
  const config = editorConfig(platformRegistry, { locale: 'zh-Hant' });
  const section = config.components.Section!;
  expect(section.fields?.title).toBeDefined();
  expect(section.fields?.moreRoute).toBeDefined();
  expect(section.defaultProps).not.toHaveProperty('moreRoute');
  const front = exploreZoneConfiguration().pages[0]!.document.content.filter((node) => node.type === 'Section');
  expect(front.map((node) => node.props.moreRoute)).toEqual(['works', 'communities']);
  for (const node of front)
    expect(Object.keys(node.props.title as object).sort()).toEqual([
      'de',
      'en',
      'es',
      'fr',
      'ja',
      'ko',
      'zh-Hans',
      'zh-Hant',
    ]);
});

test('the owner can save and preview this authored configuration without a new Zone type or publication', async () => {
  const fixture = zoneEditorFixture();
  const session = new ZoneEditorSession(fixture.transport, await fixture.transport.load());
  const configuration = exploreZoneConfiguration();
  session.edit({ configuration, mounts: [] });
  await session.save();
  const put = fixture.calls.find((call) => call.method === 'PUT');
  expect(await put?.json()).toEqual({ configuration, mounts: [] });
  expect(fixture.current().zone.visibility).toBe('private');
  for (const route of pages) {
    await session.preview(route);
    expect(session.snapshot().preview).toMatchObject({
      kind: 'ready',
      value: { template: { scope: 'route', key: route } },
    });
  }
  expect(fixture.calls.filter((call) => call.url.endsWith(':publish'))).toHaveLength(0);
});

test('configured Explore works at phone and desktop widths, preserving the routed Zone and leaving search to the shell', async () => {
  const kernel = createKernelClient('https://kernel.example.test', { fetch: createFakeKernelFetch(fixtures) });
  for (const target of [{ route: 'missing' }, { subject: fixtures.subjects[0]!.id }] as const) {
    expect(await readZonePageForRoute(kernel, { id: exploreZonePreviewId, locale: 'en', target })).toEqual({
      kind: 'missing',
    });
  }
  const browser = await chromium.launch();
  try {
    for (const [locale, width] of [
      ['zh-Hant', 390],
      ['en', 1280],
    ] as const) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, javaScriptEnabled: false });
      const home = '/' + locale + exploreZonePreviewPath;
      await page.route('https://explore.example.test/**', async (intercept) => {
        const path = new URL(intercept.request().url()).pathname;
        if (path !== home && !path.startsWith(home + '/')) return intercept.fulfill({ status: 404 });
        const route = path === home ? '' : path.slice(home.length + 1);
        const result = await readZonePageForRoute(kernel, { id: exploreZonePreviewId, locale, target: { route } });
        if (result.kind !== 'page') return intercept.fulfill({ status: 404 });
        const { document } = result.page;
        const zone = new URL(intercept.request().url()).searchParams.has('withheld')
          ? { ...result.page.zone, navigation: result.page.zone.navigation.filter((entry) => entry.route !== 'works') }
          : result.page.zone;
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
                  page: { ...result.page, route, document: merged },
                  locale,
                  heading: zone.labels[locale]!,
                  messages,
                  renderJsonLd: false,
                }),
            }),
          }),
        );
        return intercept.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: '<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><body>' + html,
        });
      });
      await page.goto('https://explore.example.test' + home);
      const masthead = page.locator('[data-zone-masthead]');
      const nav = masthead.getByRole('navigation');
      const opening = page.getByRole('heading', { level: 1, name: locale === 'en' ? 'Explore' : '探索' });
      expect(await opening.isVisible()).toBe(true);
      expect(await page.locator('[data-zone-page] form').count()).toBe(0);
      const sections = page.locator('[data-slot="page-section"]');
      await sections
        .nth(0)
        .locator('a[href="' + home + '/works"]')
        .click();
      expect(await page.locator('a[href="/' + locale + '/catalogue/people"]').isVisible()).toBe(true);
      await nav.locator(':scope > details > summary').click();
      await nav.locator('a[href="' + home + '/communities"]').click();
      expect(await page.locator('a[href="/' + locale + '/realms"]').isVisible()).toBe(true);
      await masthead.locator('a[href="' + home + '"]').click();
      expect(await opening.isVisible()).toBe(true);
      expect(await page.locator('[data-zone-page] form').count()).toBe(0);
      await page.goto('https://explore.example.test' + home + '?withheld=1');
      expect(await sections.nth(0).getByRole('heading', { level: 2 }).isVisible()).toBe(true);
      expect(await page.locator('a[href="' + home + '/works"]').count()).toBe(0);
      expect(
        await sections
          .nth(1)
          .locator('a[href="' + home + '/communities"]')
          .count(),
      ).toBe(1);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 10_000);
