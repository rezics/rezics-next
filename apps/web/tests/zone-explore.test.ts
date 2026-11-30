import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from 'playwright';
import { createKernelClient } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { planReads, platformRegistry, validateZoneConfiguration, walkStructuralContent } from '@rezics/composition';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import fixtures from '../src/kernel/fixtures.json';
import { reviewBooks, reviewMedia } from '../src/kernel/fixtures/collection-showcase';
import { exploreZonePreviewId, exploreZonePreviewPath } from '../src/kernel/fake/zone-explore';
import { exploreZoneConfiguration } from '../src/zones/examples/explore';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { readZonePageForRoute } = await import('../src/zones/zone-read');
const { ZoneComposedPage } = await import('../src/zones/zone-shell');
const { zoneEditorFixture } = await import('../src/features/zones/editor/fixture');
const { ZoneEditorSession } = await import('../src/features/zones/editor/model');
const { editorConfig } = await import('../src/features/pages/editor-config');

const pages = new Set(['', 'communities', 'works']);
const releasedScopes = Object.keys(bundledRelease.filters ?? {});

test('Explore plans one title-ordered Book read in the released book scope on each works surface', () => {
  const configuration = exploreZoneConfiguration();
  expect(validateZoneConfiguration(platformRegistry, configuration, { filters: new Set(releasedScopes) })).toEqual([]);
  expect(new Set(configuration.pages.map(({ route }) => route))).toEqual(pages);
  expect(configuration.scope).toEqual(['book/all']);
  configuration.labels.en = 'Other Zone';
  expect(exploreZoneConfiguration().labels.en).toBe('Explore');
  const destinations = new Set();
  for (const { route, document } of configuration.pages) {
    const plan = planReads(platformRegistry, document, { subject: null });
    if (route === 'communities') expect(plan.reads).toEqual({});
    else {
      expect(Object.keys(plan.reads)).toEqual([plan.nodes.books!]);
      expect(plan.reads[plan.nodes.books!]).toEqual({
        kind: 'search',
        body: { filter: { type: { in: ['schema:Book'] } }, sort: 'name', limit: route === '' ? 4 : 12 },
      });
    }
    const content = Array.from(walkStructuralContent(platformRegistry, document.content));
    expect(content.filter((node) => node.type === 'Heading' && node.props.level === 1)).toHaveLength(1);
    expect(content.some((node) => node.type === 'SearchBox')).toBe(false);
    for (const { props } of content.filter((node) => node.type === 'LinkGrid'))
      for (const { href } of props.links as { href: string }[]) destinations.add(href);
  }
  expect(destinations).toEqual(
    new Set(['/books', '/catalogue/manga', '/catalogue/game', '/catalogue/screen', '/catalogue/people', '/search']),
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
  const loaded = await fixture.transport.load();
  if (loaded.options.scopes.kind !== 'ready') throw new Error('Missing editor filter options');
  loaded.options.scopes.value.ids = releasedScopes;
  const session = new ZoneEditorSession(fixture.transport, loaded);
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

test('the Explore story reads both book windows and opens the corresponding catalogue Subject for every card', async () => {
  const client = createKernelClient('https://kernel.example.test', { fetch: createStoryRecordedKernelFetch() });
  const read = (target: { route: string } | { subject: string }, cursor?: string) =>
    readZonePageForRoute(client, { id: exploreZonePreviewId, locale: 'en', target, ...(cursor ? { cursor } : {}) });
  async function window(route: string, cursor?: string) {
    const result = await read({ route }, cursor);
    if (result.kind !== 'page') throw new Error('Missing Explore route ' + route);
    const plan = planReads(platformRegistry, result.page.document, { subject: null });
    const slot = result.page.reads[plan.nodes.books!]!;
    expect(slot.status).toBe(200);
    return slot.body as {
      subjects: { id: string; labels: { en: string }; summary: { id: string; cover: unknown } }[];
      next: string | null;
    };
  }
  const home = await window('');
  expect(home.subjects).toHaveLength(4);
  expect(home.next).toBeTruthy();
  const following = await window('', home.next!);
  const works = await window('works');
  expect(works.next).toBeNull();
  expect(following.next).toBeNull();
  expect([...home.subjects, ...following.subjects]).toEqual(works.subjects);
  expect(works.subjects.map((row) => row.labels.en)).toEqual(reviewBooks.map((book) => book.labels.en!).sort());
  expect(works.subjects.filter((row) => row.summary.cover)).toHaveLength(7);
  const membership = client.zones({ id: exploreZonePreviewId }).subjects;
  const first = await membership.get({ query: { limit: '4' } });
  expect(first.status).toBe(200);
  if (!first.data || !('subjects' in first.data) || !first.data.next) throw new Error('Missing member window');
  const second = await membership.get({ query: { limit: '4', cursor: first.data.next } });
  if (!second.data || !('subjects' in second.data)) throw new Error('Missing second member window');
  const ids = [...first.data.subjects, ...second.data.subjects].map(({ id }) => id);
  expect(ids).toEqual(reviewBooks.map((book) => book.id).sort());
  expect(second.data.next).toBeNull();
  expect((await membership.get({ query: { limit: '4', cursor: home.next! } })).status).toBe(409);
  for (const row of works.subjects) {
    const book = reviewBooks.find((entry) => entry.id === row.id)!;
    expect(row.summary.id).toBe(book.id);
    const result = await read({ subject: row.id });
    if (result.kind !== 'page') throw new Error('Missing fixture Subject ' + row.id);
    expect(result.page.subject).toBe(row.id);
    expect(result.common?.overview.subject).toBe(row.id);
    expect(JSON.stringify(result.common?.overview.reads)).toContain(book.description);
  }
  expect(await read({ subject: reviewMedia[0]!.id })).toEqual({ kind: 'missing' });
});

test('Zone book summaries omit inapplicable comparison messages and retain explicit source failures and withheld targets', async () => {
  const client = createKernelClient('https://kernel.example.test', { fetch: createStoryRecordedKernelFetch() });
  const target = { route: '' };
  const read = await readZonePageForRoute(client, { id: exploreZonePreviewId, locale: 'zh-Hant', target });
  if (read.kind !== 'page') throw new Error('Missing Explore home');
  const page = read.page;
  const key = planReads(platformRegistry, page.document, { subject: null }).nodes.books!;
  const render = (reads: typeof page.reads) =>
    renderToStaticMarkup(
      createElement(ZoneComposedPage, {
        page: { ...page, reads },
        visit: { locale: 'zh-Hant', zoneId: exploreZonePreviewId, target: { kind: 'route', route: '' } },
      }),
    );
  expect(render(page.reads)).not.toContain('data-slot="catalogue-context"');
  const body = page.reads[key]!.body as { next: string | null; subjects: { id: string }[] };
  const [hidden, failed, ...ordinary] = body.subjects;
  const disclosed = (id: string, state: 'withheld' | 'unavailable') => ({
    version: 1,
    subject: id,
    observation: 'current-catalogue',
    state,
    target: null,
  });
  const html = render({
    [key]: {
      status: 200,
      body: {
        ...body,
        subjects: [
          { ...hidden!, catalogueContext: disclosed(hidden!.id, 'withheld') },
          { ...failed!, catalogueContext: disclosed(failed!.id, 'unavailable') },
          ...ordinary,
        ],
      },
    },
  });
  expect(html).toContain('data-state="withheld"');
  expect(html).toContain('data-state="unavailable"');
  expect(html).not.toContain('/subjects/' + hidden!.id);
  expect(html).not.toContain('/subjects/' + failed!.id);
  expect(html).toContain('/subjects/' + ordinary[0]!.id);
  expect(render({ [key]: { status: 503, body: {} } })).toContain('role="alert"');
});

test('configured Explore works at phone and desktop widths, preserving the routed Zone and leaving search to the shell', async () => {
  const kernel = createKernelClient('https://kernel.example.test', { fetch: createStoryRecordedKernelFetch() });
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
        const zone = new URL(intercept.request().url()).searchParams.has('withheld')
          ? { ...result.page.zone, navigation: result.page.zone.navigation.filter((entry) => entry.route !== 'works') }
          : result.page.zone;
        const html = renderToStaticMarkup(
          createElement(ZoneComposedPage, {
            page: { ...result.page, zone },
            visit: { locale, zoneId: exploreZonePreviewId, target: { kind: 'route', route } },
          }),
        );
        return intercept.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: '<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><body>' + html,
        });
      });
      await page.goto('https://explore.example.test' + home);
      const nav = page.getByRole('navigation');
      const opening = page.getByRole('heading', { level: 1, name: locale === 'en' ? 'Explore' : '探索' });
      expect(await opening.isVisible()).toBe(true);
      expect(await page.locator('[data-zone-page] form').count()).toBe(0);
      const grid = page.locator('[data-layout="cover-grid"]');
      expect(await grid.locator('a[href*="/subjects/"]').count()).toBe(4);
      expect(await page.locator('[data-slot="see-all"]').count()).toBe(0);
      const sections = page.locator('[data-slot="page-section"]');
      await sections
        .nth(0)
        .locator('a[href="' + home + '/works"]')
        .click();
      expect(await page.locator('a[href="/' + locale + '/catalogue/people"]').isVisible()).toBe(true);
      expect(await grid.locator('a[href*="/subjects/"]').count()).toBe(8);
      await nav.locator('a[href="' + home + '/communities"]').click();
      expect(await page.locator('a[href="/' + locale + '/search"]').isVisible()).toBe(true);
      await nav.locator('a[href="' + home + '"]').click();
      expect(await opening.isVisible()).toBe(true);
      expect(await page.locator('[data-zone-page] form').count()).toBe(0);
      await page.goto('https://explore.example.test' + home + '?withheld=1');
      expect(await sections.nth(0).locator('#section-works').isVisible()).toBe(true);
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
