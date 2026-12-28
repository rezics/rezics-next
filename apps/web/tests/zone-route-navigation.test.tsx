import { expect, test } from 'bun:test';
import { chromium } from 'playwright';
import { renderToStaticMarkup } from 'react-dom/server';
import { SecondaryNavigation, secondarySearchLinks, zoneMenuPrefix } from '../src/shell/secondary-navigation';
import { zoneRouteHref } from '../src/zones/destinations';
import { zoneNavigationDestinations } from '../src/zones/navigation';
import { ZonePageNavigation } from '../src/zones/zone-page-navigation';

const id = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const locale = 'zh-Hant';
const base = zoneRouteHref(locale, id);
const routes = [
  '',
  'guide',
  'guide-tools',
  'guide/history',
  'guide/history/releases',
  'withheld/remaining',
  'withheld/remaining/notes',
];
const navigation = routes.map((route) => ({ route, href: zoneRouteHref(locale, id, route) }));

function html(current?: string) {
  return renderToStaticMarkup(
    <SecondaryNavigation
      menu={{
        label: '區域導覽',
        home: { label: '首頁', href: base, current: current === '' },
        destinations: zoneNavigationDestinations(navigation, locale, current),
      }}
      trail={[]}
    />,
  );
}

test('Zone menus fill the available row in order and reclaim the chevron when all entries fit', () => {
  const widths = [69.5, 80.25, 141, 33];
  expect(zoneMenuPrefix(widths, 109, 40)).toBe(0);
  expect(zoneMenuPrefix(widths, 109.5, 40)).toBe(1);
  expect(zoneMenuPrefix(widths, 189.75, 40)).toBe(2);
  expect(zoneMenuPrefix(widths, 323.5, 40)).toBe(2);
  expect(zoneMenuPrefix(widths, 323.75, 40)).toBe(4);
  expect(zoneMenuPrefix([401, 60], 360, 40)).toBe(0);
  expect(zoneMenuPrefix([], 0, 40)).toBe(0);
});

test('groups disclosed routes under their nearest disclosed parent in route order', () => {
  const destinations = zoneNavigationDestinations(navigation, locale, 'guide/history/releases');
  expect(destinations.map(({ label }) => label)).toEqual(['Guide', 'Guide Tools', 'Withheld / Remaining']);
  expect(destinations[0]).toMatchObject({
    landing: { href: base + '/guide' },
    children: [
      {
        label: 'History',
        landing: { href: base + '/guide/history' },
        children: [{ label: 'Releases', href: base + '/guide/history/releases', current: true }],
      },
    ],
  });
  expect(secondarySearchLinks({ destinations }).map(({ href }) => href)).toEqual(
    [
      'guide',
      'guide/history',
      'guide/history/releases',
      'guide-tools',
      'withheld/remaining',
      'withheld/remaining/notes',
    ].map((route) => zoneRouteHref(locale, id, route)),
  );
  expect(zoneNavigationDestinations(navigation.slice(0, 1), locale)).toEqual([]);
  expect(zoneNavigationDestinations([], locale)).toEqual([]);
});

test('renders one exact localized link per disclosed route and marks only the current page', () => {
  const markup = html('guide/history/releases');
  for (const route of routes) expect(markup.split('href="' + zoneRouteHref(locale, id, route) + '"')).toHaveLength(2);
  expect(markup).not.toContain('href="' + base + '/withheld"');
  expect(markup).not.toContain('cursor=');
  expect(markup).toContain('href="' + base + '/guide/history/releases" aria-current="page"');
  expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html(undefined)).not.toContain('aria-current=');
});

test('page turns distinguish equal path tails and skip a withheld Home and parents', () => {
  const zone = {
    id,
    revision: '3',
    appearance: {},
    labels: { en: 'Club' },
    primaryLanguage: 'en' as const,
    navigation: [{ route: 'garden/visit' }, { route: 'map' }, { route: 'workshop/visit' }],
  };
  const footer = (route: string, visibility: 'public' | 'unlisted' | 'private' = 'public') =>
    renderToStaticMarkup(
      <ZonePageNavigation zone={{ ...zone, visibility }} locale={locale} route={route} compact={false} />,
    );
  const html = footer('map');
  expect(html).toContain(`href="${base}/garden/visit" rel="prev"`);
  expect(html).toContain('Garden / Visit');
  expect(html).toContain(`href="${base}/workshop/visit" rel="next"`);
  expect(html).toContain('Workshop / Visit');
  expect(html.match(/<a /g)).toHaveLength(2);
  expect(footer('old-name')).toBe('');
  expect(html).toContain('<button');
  expect(footer('map', 'private')).not.toContain('<button');
  expect(footer('map', 'unlisted')).not.toContain('<button');
});

test('nested routes disclose with a keyboard in the shared navigation without JavaScript', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(5_000);
    await page.setContent(html('guide/history/releases'));
    const nav = page.locator('[data-shell-secondary-navigation]');
    const overview = nav.locator(':scope > details > summary');
    expect(await overview.getAttribute('aria-label')).toBe('區域導覽');
    expect(await overview.textContent()).toBe('');
    const guide = nav.locator('summary').filter({ hasText: /^Guide$/ });
    const history = nav.locator('summary').filter({ hasText: /^History$/ });
    const destination = nav.getByRole('link', { name: 'Releases' });
    expect(await destination.isVisible()).toBe(false);
    await overview.press('Enter');
    await page.keyboard.press('Tab');
    expect(await guide.evaluate((item) => item === document.activeElement)).toBe(true);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    expect(await history.evaluate((item) => item === document.activeElement)).toBe(true);
    await page.keyboard.press('Space');
    expect(await destination.isVisible()).toBe(true);
    expect(await destination.getAttribute('href')).toBe(base + '/guide/history/releases');
    expect(await destination.getAttribute('aria-current')).toBe('page');
    await page.keyboard.press('Space');
    expect(await destination.isVisible()).toBe(false);
  } finally {
    await browser.close();
  }
}, 30_000);
