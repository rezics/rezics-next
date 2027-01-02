import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CreatorSalesAddress } from '../src/checkout/creator-sales-address';

test('malformed saved cursor stays editable and correction or restart stays on the creator sales route', () => {
  const html = renderToStaticMarkup(createElement(CreatorSalesAddress, { locale: 'en', cursor: 'bad<&"' }));

  expect(html).toContain('method="get"');
  expect(html).toContain('action="/en/creator/sales"');
  expect(html).toContain('name="cursor"');
  expect(html).toContain('value="bad&lt;&amp;&quot;"');
  expect(html).toMatch(/maxlength="4096"/i);
  expect(html).toContain('href="/en/creator/sales"');
});

test('a malformed non-string cursor is not reflected into the correction field', () => {
  const html = renderToStaticMarkup(createElement(CreatorSalesAddress, { locale: 'en' }));
  expect(html).toContain('value=""');
});

test('sales coordinates retain eight predecessors, branch after Previous and stage exact cursor-free Restart', async () => {
  const { CreatorSalesWindows } = await import('../src/checkout/creator-sales-windows');
  const windows = new CreatorSalesWindows(undefined);
  const raw = ' +/=😀'.repeat(400);
  windows.stage('next', raw);
  expect(windows.current).toBeUndefined();
  expect(windows.trail.prior).toHaveLength(0);
  expect(windows.staged?.cursor).toBe(raw);
  windows.accept();
  expect(windows.trail).toEqual({ page: 2, prior: [undefined] });
  for (let n = 0; n < 10; n++) {
    windows.stage('next', `page-${n}`);
    windows.accept();
  }
  expect(windows.trail.page).toBe(12);
  expect(windows.trail.prior).toHaveLength(8);
  windows.stage('previous', 'page-6');
  expect(windows.current).toBe('page-9');
  windows.accept();
  expect(windows.trail.page).toBe(9);
  expect(windows.trail.prior).toEqual(['page-1', 'page-2', 'page-3', 'page-4', 'page-5']);
  windows.stage('next', 'branch+/=');
  windows.accept();
  for (let n = 0; n < 6; n++) {
    expect(windows.trail.prior.length).toBeGreaterThan(0);
    windows.stage('previous', windows.trail.prior.at(-1));
    windows.accept();
  }
  expect(windows.trail.prior).toHaveLength(0);
  windows.stage('first', undefined);
  expect(windows.current).toBe('page-1');
  expect(windows.staged).toEqual({ movement: 'first', cursor: undefined });
  windows.accept();
  expect(windows.current).toBeUndefined();
  expect(windows.trail.prior).toHaveLength(0);
  expect(windows.trail.page).toBe(1);
  expect(new CreatorSalesWindows('direct-later').trail).toEqual({ page: null, prior: [] });
});
