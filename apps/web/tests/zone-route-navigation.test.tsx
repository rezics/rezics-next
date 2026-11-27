import { expect, test } from 'bun:test';
import { chromium } from 'playwright';
import { renderToStaticMarkup } from 'react-dom/server';
import { ZoneRouteNavigation, zoneRouteGroups } from '../src/zones/navigation';

const id = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const routes = [
  '',
  'guide',
  'guide-tools',
  'guide/history',
  'guide/history/releases',
  'withheld/remaining',
  'withheld/remaining/notes',
];
const navigation = routes.map((route) => ({ route }));
const label = (segment: string) =>
  segment ? segment[0]!.toUpperCase() + segment.slice(1).replaceAll('-', ' ') : '首頁';

function html(current?: string) {
  return renderToStaticMarkup(
    <ZoneRouteNavigation zone={{ id, navigation }} locale="zh-Hant" current={current} name="區域導覽" label={label} />,
  );
}

test('builds two tiers only from disclosed paths and preserves relative order', () => {
  expect(zoneRouteGroups(navigation)).toEqual([
    { route: '', children: [] },
    { route: 'guide', children: ['guide/history', 'guide/history/releases'] },
    { route: 'guide-tools', children: [] },
    { route: 'withheld/remaining', children: ['withheld/remaining/notes'] },
  ]);
  expect(zoneRouteGroups([{ route: 'hidden/leaf' }])).toEqual([{ route: 'hidden/leaf', children: [] }]);
  expect(zoneRouteGroups([{ route: '' }])).toEqual([{ route: '', children: [] }]);
  expect(zoneRouteGroups([])).toEqual([]);
});

test('renders one exact localized link per disclosed route and no fabricated parent', () => {
  const markup = html('guide/history/releases');
  const base = '/zh-Hant/zones/' + id;
  for (const route of routes) {
    const href = route ? base + '/' + route : base;
    expect(markup.split('href="' + href + '"')).toHaveLength(2);
  }
  expect(markup).not.toContain('href="' + base + '/withheld"');
  expect(markup).not.toContain('cursor=');
  expect(markup).toContain('href="' + base + '/guide/history/releases" aria-current="page"');
  expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
  expect(markup.match(/<details open=""/g)).toHaveLength(1);
  expect(markup).toContain('History / Releases');
  expect(html(undefined)).not.toContain('aria-current=');
});

test('second-tier routes disclose and receive keyboard focus without JavaScript after SSR', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    await page.setContent(html(''));
    const nav = page.getByRole('navigation', { name: '區域導覽' });
    const section = nav.locator('summary').filter({ hasText: /^Guide$/ });
    const path = nav.getByRole('link', { name: 'History / Releases' });
    expect(await path.isVisible()).toBe(false);
    await section.press('Enter');
    expect(await path.isVisible()).toBe(true);
    expect(await path.getAttribute('href')).toBe('/zh-Hant/zones/' + id + '/guide/history/releases');
    await page.keyboard.press('Tab');
    expect(
      await nav.getByRole('link', { name: 'Guide', exact: true }).evaluate((link) => link === document.activeElement),
    ).toBe(true);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Space');
    expect(await path.isVisible()).toBe(false);

    await page.setContent(html('guide/history/releases'));
    expect(await path.isVisible()).toBe(true);
    expect(await path.getAttribute('aria-current')).toBe('page');
  } finally {
    await browser.close();
  }
});
