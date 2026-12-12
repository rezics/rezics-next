import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import type { Cursors, Inventory, Page } from '../src/accounts/management/data';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { fireEvent, within } = await import('@testing-library/dom');
const { createRoot } = await import('react-dom/client');
const { ManagedAccountsPage } = await import('../src/accounts/management/pages');
const { inventoryExample, organization, readingGroup } = await import('../src/accounts/management/story-api');
const { m } = await import('../src/paraglide/messages.js');
afterAll(() => dom.restore());

test('local account lookup keeps both occurrences, admission, paging and private visit boundaries', async () => {
  const inventory = inventoryExample();
  inventory.organizations.next = 'teams +/=';
  inventory.responsibilities.next = 'operators +/=';
  inventory.organizations.items.push({
    account: { ...readingGroup, displayName: null },
    navigation: { state: 'concealed' },
    role: 'member',
  });
  inventory.responsibilities.items.push({
    account: organization,
    accountId: organization.id,
    reservationId: '01a1a000-0000-7000-8000-000000000110',
    state: 'reconciling',
    navigation: { state: 'unavailable' },
  });
  const page: Page<Inventory> = { state: 'ready', value: inventory, issuer: null, organizationsAvailable: false };
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const render = (data: Page<Inventory>, cursors: Cursors = {}) =>
    act(async () => root.render(<ManagedAccountsPage page={data} cursors={cursors} retry={() => {}} />));
  const ui = within(host);
  const input = () => ui.getByRole('searchbox', { name: m.rwacclocate_scope() }) as HTMLInputElement;
  const type = (value: string) =>
    act(async () => {
      fireEvent.input(input(), { target: { value } });
    });
  const key = (key: string) =>
    act(async () => {
      fireEvent.keyDown(input(), { key });
    });
  try {
    await render(page);
    const links = () => Array.from(host.querySelectorAll('a'), (link) => link.getAttribute('href'));
    const destinations = links();
    const memberships = within(ui.getByRole('region', { name: m.managed_organizations_title() }));
    const operated = within(ui.getByRole('region', { name: m.managed_operated_title() }));
    const membership = memberships.getByRole('heading', { name: organization.displayName }).closest('li')!;
    const management = membership.querySelector('a[data-content-item-link="management"]');
    expect(management).not.toBeNull();
    const pending = operated.getByRole('heading', { name: organization.displayName }).closest('li')!;
    const status = within(ui.getByRole('search', { name: m.rwacclocate_scope() })).getByRole('status');
    await type('@' + readingGroup.handle);
    expect(status.textContent).toBe(m.rw_access_no_matches());
    expect(host.textContent).not.toContain(readingGroup.handle);
    await type('  @ATLAS-EDITORS ');
    expect(status.textContent).toContain(m.reader_find_position({ position: 1, count: 2 }));
    expect(status.textContent).toContain(m.managed_owner());
    await key('Enter');
    expect(document.activeElement).toBe(management);
    input().focus();
    await key('ArrowUp');
    expect(status.textContent).toContain(m.managed_reconciling());
    await key('Enter');
    expect(document.activeElement).toBe(pending);
    expect(pending.querySelector('a[data-content-item-link="management"]')).toBeNull();
    expect(links()).toEqual(destinations);
    expect(location.search).toBe('');
    await render(page, { organizationsCursor: 'teams +/=' });
    expect(input().value).toBe('');
    await type('Atlas');
    await render(page, { organizationsCursor: 'teams +/=', operatorsCursor: 'operators +/=' });
    expect(input().value).toBe('');
    await type('Atlas');
    await render({ state: 'signed-out' });
    expect(ui.queryByRole('searchbox')).toBeNull();
    await render(page);
    expect(input().value).toBe('');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
