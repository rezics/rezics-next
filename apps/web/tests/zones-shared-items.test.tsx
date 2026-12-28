import { installReactGlobals } from './support/dom-globals.ts';
import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UI_LOCALES } from '@rezics/composition';
import type { ListOutcome } from '../src/features/zones/manage/model';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/my/zones' });
const restoreDomGlobals = installReactGlobals(window, {
  HTMLButtonElement: window.HTMLButtonElement,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
});

const { createRoot } = await import('react-dom/client');
const { MyZonesLink } = await import('../src/features/zones/manage/return-link');
const { ZonesOwnerWorkspace } = await import('../src/features/zones/manage/workspace');
const { fixtureZone, fixtureZoneId, zonesFixture } =
  await import('../src/stories/zones/owner-workspace/zone-management-fixtures');
const { m } = await import('../src/paraglide/messages.js');

afterAll(async () => {
  await window.happyDOM.close();
  restoreDomGlobals();
});

test('active and trash supplied summaries share item semantics while keeping native destinations independent', () => {
  for (const locale of UI_LOCALES) {
    const options = { locale };
    const zone = { ...fixtureZone(), labels: { ja: '読書の記録' }, primaryLanguage: 'ja' as const };
    const host = document.createElement('div');
    const render = (deleted: boolean, restoreUntil: string | null = null, cursor?: string) => {
      host.innerHTML = renderToStaticMarkup(
        <ZonesOwnerWorkspace
          locale={locale}
          input={{ deleted, ...(cursor ? { cursor } : {}) }}
          outcome={{
            kind: 'ready',
            page: {
              zones: [{ ...zone, deletedAt: deleted ? '2026-01-01T12:00:00.000Z' : null, restoreUntil }],
              next: 'opaque+/cursor==',
            },
          }}
          onChange={async () => ({ kind: 'unavailable' })}
          onReload={() => {}}
        />,
      );
      return host.querySelector('li')!;
    };
    const active = render(false);
    const title = active.querySelector('h2[data-content-item-slot="title"]');
    expect(title?.textContent).toBe('読書の記録');
    expect(title?.getAttribute('lang')).toBe('ja');
    const primary = active.querySelector('a[data-slot="list-row-link"]');
    expect(primary?.getAttribute('href')).toBe(`/${locale}/my/zones/${fixtureZoneId}/edit`);
    expect(primary?.getAttribute('aria-label')).toBe(m.zones_owner_configure_named({ title: '読書の記録' }, options));
    expect(primary?.querySelector('a, button')).toBeNull();
    const actions = active.querySelector('[data-content-item-slot="actions"]');
    expect(actions?.closest('a')).toBeNull();
    expect(actions?.querySelector(`a[href="/${locale}/zones/${fixtureZoneId}"]`)?.textContent).toBe(
      m.zones_owner_open({}, options),
    );
    expect(active.querySelectorAll(`a[href="/${locale}/my/zones/${fixtureZoneId}/edit"]`)).toHaveLength(1);
    expect(actions?.querySelector('button')?.disabled).toBe(false);
    expect(active.querySelector('[data-content-item-slot="metadata"]')?.textContent).toContain(
      m.zones_owner_private({}, options),
    );

    expect(active.querySelector('[data-content-item-slot="metadata"]')?.textContent).toContain(
      m.rw_curation_visible_pages({ count: new Intl.NumberFormat(locale).format(zone.navigation.length) }, options),
    );
    const later = render(false, null, 'opaque+/cursor==');
    const edit = later.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]')!;
    const listCursor = new URL(edit.href).searchParams.get('listCursor')!;
    expect(listCursor).toBe('opaque+/cursor==');
    expect(later.querySelector('a[href*="/zones/"]:not([data-slot="list-row-link"])')?.getAttribute('href')).toBe(
      `/${locale}/zones/${fixtureZoneId}`,
    );
    host.innerHTML = renderToStaticMarkup(<MyZonesLink locale={locale} listCursor={listCursor} />);
    const back = new URL(host.querySelector('a')!.href);
    expect(back.pathname).toBe(`/${locale}/my/zones`);
    expect(back.searchParams.get('cursor')).toBe(listCursor);

    const deadline = '2099-03-04T12:30:00.000Z';
    const trash = render(true, deadline);
    expect(trash.querySelector('h2[data-content-item-slot="title"]')?.textContent).toBe('読書の記録');
    expect(trash.querySelector('a')).toBeNull();
    expect(trash.querySelector('time')?.getAttribute('datetime')).toBe(deadline);
    expect(trash.querySelector('time')?.textContent).toBe(
      new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'long', timeZone: 'UTC' }).format(
        new Date(deadline),
      ),
    );
    expect(trash.querySelector('[data-content-item-slot="actions"] button')?.disabled).toBe(false);
    const next = [...host.querySelectorAll('a')].find((link) => link.textContent === m.zones_owner_next({}, options));
    expect(new URL(next!.href).searchParams.get('cursor')).toBe('opaque+/cursor==');
    for (const expiredDeadline of ['2020-01-01T12:00:00.000Z', null]) {
      const expired = render(true, expiredDeadline);
      expect(expired.querySelector('a')).toBeNull();
      expect(expired.querySelector('[data-content-item-slot="actions"] button')?.disabled).toBe(true);
      expect(expired.querySelector('[role="status"]')?.textContent).toBe(
        expiredDeadline ? m.zones_owner_expired({}, options) : m.zone_editor_option_unavailable({}, options),
      );
    }

    zone.labels = {} as typeof zone.labels;
    const unnamed = render(false);
    expect(unnamed.querySelector('h2[data-content-item-slot="title"]')?.textContent).toBe(
      m.zones_owner_unnamed({}, options),
    );
  }
});

test('an empty continuation keeps the first-page exit without claiming the owner has no sites', () => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <ZonesOwnerWorkspace
      locale="en"
      input={{ deleted: false, cursor: 'opaque+/==' }}
      outcome={{ kind: 'ready', page: { zones: [], next: null } }}
      onChange={async () => ({ kind: 'denied' })}
      onReload={() => {}}
    />,
  );
  expect(host.textContent).toContain(m.zone_directory_empty_page({}, { locale: 'en' }));
  expect(host.textContent).not.toContain(m.zones_owner_empty({}, { locale: 'en' }));
  expect(
    [...host.querySelectorAll('a')]
      .find((link) => link.textContent === m.zones_owner_start({}, { locale: 'en' }))
      ?.getAttribute('href'),
  ).toBe('/en/my/zones?deleted=false');
});

test('shared owner items confirm deletion, retry the identical uncertain request, and restore after a fresh read', async () => {
  const api = zonesFixture('uncertain');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const options = { locale: 'en' as const };
  let deleted = false;
  let outcome: ListOutcome = await api.list({ deleted });
  let reloads = 0;
  const render = () =>
    root.render(
      <ZonesOwnerWorkspace
        key={String(deleted)}
        locale="en"
        input={{ deleted }}
        outcome={outcome}
        onChange={api.change}
        onReload={async () => {
          reloads += 1;
          outcome = await api.list({ deleted });
          render();
        }}
      />,
    );
  async function settle(action: () => void) {
    await act(async () => {
      action();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  function button(container: ParentNode, label: string) {
    const found = [...container.querySelectorAll('button')].find((candidate) => candidate.textContent === label);
    if (!found) throw new Error(`Missing button: ${label}`);
    return found as HTMLButtonElement;
  }
  try {
    await settle(render);
    const trigger = button(
      host.querySelector('[data-content-item-slot="actions"]')!,
      m.zones_owner_trash_action({}, options),
    );
    trigger.focus();
    expect(document.activeElement).toBe(trigger);
    await settle(() => trigger.click());
    expect(api.calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
    const dialog = document.querySelector('[role="alertdialog"]')!;
    expect(dialog).not.toBeNull();
    await settle(() => button(dialog, m.zones_owner_trash_action({}, options)).click());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.zones_owner_unavailable({}, options));
    const original = api.calls.find((call) => call.method === 'DELETE');
    expect(original).toMatchObject({ path: `/v1/zones/${fixtureZoneId}`, match: '"3"' });
    await settle(() => button(host, m.zones_owner_retry({}, options)).click());
    expect(api.calls.filter((call) => call.method === 'DELETE')).toEqual([original, original]);
    expect(reloads).toBe(1);
    expect(host.textContent).toContain(m.zones_owner_trashed({}, options));

    deleted = true;
    outcome = await api.list({ deleted });
    await settle(render);
    expect(host.querySelector('li a')).toBeNull();
    const restore = button(host, m.zones_owner_restore({}, options));
    expect(restore.disabled).toBe(false);
    expect(Date.parse(host.querySelector('time')!.getAttribute('datetime')!)).toBeGreaterThan(Date.now());
    await settle(() => restore.click());
    expect(api.calls.find((call) => call.path.endsWith(':restore'))).toMatchObject({ method: 'POST', match: '"4"' });
    expect(reloads).toBe(2);
    expect(host.textContent).toContain(m.zones_owner_restored({}, options));
  } finally {
    await settle(() => root.unmount());
    host.remove();
  }
});
