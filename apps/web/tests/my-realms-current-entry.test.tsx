import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import example from '../src/kernel/recorded/my-realms.json';
import { interfaceCursors, interfaceInventory, interfaceRealmId } from '../src/kernel/fake/realm-home-interface';
import { formatMyRealmsCurrent } from '../src/community/my-realms-native';
import { MyRealmsPageView } from '../src/community/my-realms-page';
import { m } from '../src/paraglide/messages.js';
import { deLocalizeUrl, getLocale, localizeUrl, overwriteGetLocale } from '../src/paraglide/runtime.js';
import { productLink, type ProductSite } from '../src/product-entry-navigation';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import type { MyRealmsCurrentController, MyRealmsNativeItem } from '../src/community/my-realms-current/contract';
import { createMyRealmsLeaveIntent, sameLeaveAdmission } from '../src/community/my-realms-current/selection';
import { realmLeaveReadResolves } from '../src/community/realm-leave-recovery';

const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;

function itemAt(index: number): MyRealmsNativeItem {
  const source = example.items[0];
  if (!source) throw new Error('The My Realms recording needs a current member example.');
  const realmId = `0192f3a0-6c1e-7b2a-9d4e-${String(index + 1).padStart(12, '0')}`;
  return {
    ...source,
    realmId,
    name: `Readers ${index}`,
    current: {
      ...source.current,
      destination: { ...source.current.destination, realmId },
      actions: {
        state: 'current',
        enter: { state: 'available', method: 'GET', path: `/v1/realms/${realmId}`, body: null, expectedStatus: 200 },
        manage: {
          state: 'available',
          method: 'GET',
          path: `/v1/realms/${realmId}/settings`,
          body: null,
          expectedStatus: 200,
        },
        leave: {
          state: 'available',
          method: 'DELETE',
          path: `/v1/realms/${realmId}/membership`,
          body: null,
          expectedStatus: 202,
        },
      },
    },
  };
}

test('installed My Realms projection keeps one bounded ordered native page with current advice and no row reads', async () => {
  for (const count of [0, 1, 10, 20]) {
    const items = Array.from({ length: count }, (_, index) => itemAt(index));
    const next = 'opaque/sparse?cursor=%25';
    let reads = 0;
    const client = createKernelClient('https://kernel.example', {
      fetch: async () => {
        reads++;
        return Response.json({ items, next });
      },
    });
    const { data } = await client.me.realms.get();
    if (!data) throw new Error('Expected the recorded My Realms current page.');
    const page = formatMyRealmsCurrent(data);
    expect(page.realms).toEqual(items.map(({ realmId, name, current }) => ({ realmId, name, current })));
    expect(page.realms.map((row) => row.realmId)).toEqual(items.map(({ realmId }) => realmId));
    expect(page.next).toBe(next);
    expect(reads).toBe(1);
  }

  const oversized = createKernelClient('https://kernel.example', {
    fetch: async () => Response.json({ items: Array.from({ length: 21 }, (_, index) => itemAt(index)), next: null }),
  });
  const { data } = await oversized.me.realms.get();
  if (!data) throw new Error('Expected the concrete oversized fixture.');
  expect(() => formatMyRealmsCurrent(data)).toThrow('My Realms page exceeded its installed page bound');
});

test('routed My Realms fixtures carry native management advice and keep withheld actions prohibited', () => {
  const member = formatMyRealmsCurrent(interfaceInventory(interfaceCursors.member)!).realms[0]!;
  expect(member.realmId).toBe(interfaceRealmId);
  expect(member.current.actions.manage).toMatchObject({
    state: 'available',
    path: `/v1/realms/${interfaceRealmId}/settings`,
  });
  const withheld = formatMyRealmsCurrent(interfaceInventory(interfaceCursors.withheld)!).realms[0]!;
  expect(withheld.current.actions.enter.state).toBe('prohibited');
  expect(withheld.current.actions.manage.state).toBe('prohibited');
});

test('selected leave admission freezes the Account episode, advice, key and credential through uncertainty', () => {
  const row = formatMyRealmsCurrent({ items: [itemAt(0)], next: null }).realms[0]!;
  const page = { cursor: null };
  const intent = createMyRealmsLeaveIntent({
    page,
    visitId: 'my-realms-visit',
    accountId: 'account-current',
    row,
    advice: row.current.actions.leave as Extract<typeof row.current.actions.leave, { state: 'available' }>,
    credential: 'csrf-original',
    key: '123e4567-e89b-42d3-a456-426614174000',
    observation: 4,
  });

  expect(intent.attempt.body).toEqual({
    realmId: row.realmId,
    action: 'leave',
    idempotencyKey: '123e4567-e89b-42d3-a456-426614174000',
  });
  expect(intent.attempt.credential).toBe('csrf-original');
  expect(sameLeaveAdmission(intent, row)).toBe(true);

  const replacementEpisode = {
    ...row,
    current: {
      ...row.current,
      viewer: {
        ...row.current.viewer,
        membership: {
          ...row.current.viewer.membership,
          reservationId: 'new-membership-episode',
        },
      },
    },
  };
  const replacementAdvice = {
    ...row,
    current: {
      ...row.current,
      actions: {
        ...row.current.actions,
        leave: { ...row.current.actions.leave, expectedStatus: 200 as const },
      },
    },
  };
  expect(sameLeaveAdmission(intent, replacementEpisode)).toBe(false);
  expect(sameLeaveAdmission(intent, replacementAdvice)).toBe(false);
  expect(realmLeaveReadResolves({ kind: 'uncertain', ownerReason: 'unavailable' }, 'none')).toBe(false);
});

async function render(
  items: MyRealmsNativeItem[],
  next: string | null,
  locale: (typeof locales)[number],
  currentController?: MyRealmsCurrentController,
  site?: ProductSite,
) {
  const response = { items, next };
  const client = createKernelClient('https://kernel.example', { fetch: async () => Response.json(response) });
  const { data } = await client.me.realms.get();
  if (!data) throw new Error('Expected the supplied native page.');
  const page = { signedIn: true, ...formatMyRealmsCurrent(data) };
  const root = createRootRoute({ component: Outlet });
  const route = createRoute({
    getParentRoute: () => root,
    path: '/realms',
    component: () => createElement(MyRealmsPageView, { page, currentController }),
  });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [`/${locale}/realms`] }),
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url).href,
      output: ({ url }) => productLink(localizeUrl(url, { locale }), site),
    },
  });
  await router.load();
  const previousLocale = getLocale;
  overwriteGetLocale(() => locale);
  try {
    return { markup: renderToString(createElement(RouterProvider, { router })), page };
  } finally {
    overwriteGetLocale(previousLocale);
  }
}

test('rendered current rows expose only admitted destinations and retain supplied media, description and sparse cursor', async () => {
  for (const locale of locales) {
    for (const count of [0, 1, 10, 20]) {
      const items = Array.from({ length: count }, (_, index) => itemAt(index));
      const cursor = 'opaque/sparse?cursor=%25';
      const { markup, page } = await render(items, cursor, locale);
      const rows = [...markup.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gu)].map((match) => match[1]!);
      expect(rows).toHaveLength(count);
      rows.forEach((row, index) => {
        const realm = page.realms[index]!;
        expect(row).toContain(`>${realm.name}<`);
        expect(row).toContain(realm.current.description);
        const actionLinks = [...row.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/gu)];
        expect(actionLinks.map(([, , label]) => label)).toEqual([
          realm.name,
          m.my_realms_contributions({}, { locale }),
          m.my_realms_manage({}, { locale }),
        ]);
        expect(actionLinks[0]![1]).toContain(`href="/${locale}/realms/${realm.realmId}"`);
        expect(actionLinks[1]![1]).toContain(
          `href="/${locale}/search/realm-author?realm=${realm.realmId}&amp;scope=self"`,
        );
        expect(actionLinks[2]![1]).toContain(`href="/${locale}/realms/${realm.realmId}/members"`);
        for (const [, attributes] of actionLinks) expect(attributes).not.toMatch(/\brole=/u);
        expect(row).not.toContain('<button'); // Explanatory read-only copy is not a Leave action.
        expect(row).not.toContain(m.realm_appearance_no_image({}, { locale }));
        expect(row).not.toContain(m.realm_appearance_image_unavailable({}, { locale }));
      });
      const continuation = markup.match(/<a\b([^>]*)>([\s\S]*?)<\/a>/gu)?.find((anchor) => /[?&]cursor=/u.test(anchor));
      expect(continuation).toBeDefined();
      expect(
        new URL(continuation!.match(/href="([^"]+)"/)![1]!, 'https://site.example').searchParams.get('cursor'),
      ).toBe(cursor);
      expect(markup).not.toContain(m.realms_empty({}, { locale }));
    }
  }
});

test('the Realms site keeps entry and management links without opening an unscoped author search', async () => {
  const item = itemAt(0);
  const { markup } = await render([item], null, 'en', undefined, {
    entry: { origin: 'https://realms.example.test', mode: 'site', product: 'realms' },
    website: 'https://www.example.test',
  });
  expect(markup).toContain(`href="/en/realms/${item.realmId}"`);
  expect(markup).toContain(`href="/en/realms/${item.realmId}/members"`);
  expect(markup).not.toContain('/search/realm-author');
  expect(markup).toContain('role="link" aria-disabled="true"');
  expect(markup).toContain(m.my_realms_contributions());
  expect(markup).toContain(m.library_subject_unavailable());
});

test('one leave review follows the selected row’s Leave control and independent advice stays on each row', async () => {
  const messages = { locale: 'en' } as const;
  const admitted = itemAt(0);
  const source = itemAt(1);
  const withheld: MyRealmsNativeItem = {
    ...source,
    current: {
      ...source.current,
      actions: { ...source.current.actions, enter: { state: 'prohibited', reason: 'not_authorized' } },
    },
  };
  const selected = formatMyRealmsCurrent({ items: [withheld], next: null }).realms[0]!;
  const controller: MyRealmsCurrentController = {
    ready: true,
    review: { row: selected, phase: 'review', standing: 'member', retryAllowed: false },
    select() {},
    cancel() {},
    confirm() {},
    retry() {},
    refresh() {},
    discard() {},
  };
  const { markup } = await render([admitted, withheld], null, 'en', controller);
  const rows = [...markup.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gu)].map((match) => match[1]!);
  expect(rows).toHaveLength(2);
  expect(markup.match(/data-slot="my-realms-leave-review"/gu)).toHaveLength(1);
  expect(rows[0]).not.toContain('my-realms-leave-review');
  const footer = rows[1]!.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/u)?.[1];
  expect(footer).toMatch(
    /aria-expanded="true"[^>]*>[\s\S]*?<\/button><section\b[^>]*data-slot="my-realms-leave-review"/u,
  );
  const review = markup.split('data-slot="my-realms-leave-review"')[1]!.split('</section>')[0]!;
  expect(review).toContain(`<h3`);
  expect(review).toContain(m.my_realms_leave_confirm({ realm: selected.name }, messages));
  expect(review).not.toContain(admitted.name);
  expect(review).toContain(m.my_realms_leave_confirm_button({}, messages));
  expect(review).toContain(m.action_cancel({}, messages));
  expect(rows[0]).not.toContain(m.my_realms_leave_confirm_button({}, messages));
  for (const row of rows) expect(row).toContain(m.realm_leave({}, messages));
  expect(rows[0]).toContain('aria-expanded="false"');
  expect(rows[1]).toContain('aria-expanded="true"');
  expect(rows[1]).toMatch(/aria-controls="[^"]+-leave-review"/u);
  expect(rows[1]).not.toContain(`/realms/${withheld.realmId}"`);
  expect(rows[1]).toContain(`/realms/${withheld.realmId}/members`);
  expect(rows[1]).toContain(m.my_realms_action_prohibited({ action: m.my_realms_open({}, messages) }, messages));

  for (const [phase, status] of [
    ['submitting', m.realm_leave_recovery_label({}, messages)],
    ['pending', m.realm_membership_checking({}, messages)],
    ['uncertain', m.realm_leave_uncertain({}, messages)],
    ['refused', m.realm_leave_owner_required({}, messages)],
    ['blocked', m.my_realms_leave_blocked({}, messages)],
  ] as const) {
    const { markup: state } = await render([admitted, withheld], null, 'en', {
      ...controller,
      review: { ...controller.review!, phase, retryAllowed: phase === 'uncertain', ownerReason: 'last-owner' },
    });
    expect(state.match(/data-slot="my-realms-leave-review"/gu)).toHaveLength(1);
    expect(state).toContain(`data-phase="${phase}"`);
    expect(state).not.toContain(m.my_realms_leave_confirm({ realm: selected.name }, messages));
    if (phase === 'submitting') expect(state).not.toContain(m.realm_membership_checking({}, messages));
    expect(state).toContain(status);
    expect(state).not.toContain(m.my_realms_leave_confirm_button({}, messages));
  }
  const { markup: retired } = await render([admitted], null, 'en', controller);
  expect(retired).not.toContain('my-realms-leave-review');
});
