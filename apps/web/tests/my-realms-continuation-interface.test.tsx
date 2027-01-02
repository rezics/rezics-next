import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { renderToString } from 'react-dom/server';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { MyRealmsPageView } from '../src/community/my-realms-page';
import type { MyRealmsPage } from '../src/community/realm-page-model';
import { m } from '../src/paraglide/messages.js';
import { deLocalizeUrl, getLocale, localizeUrl, locales, overwriteGetLocale } from '../src/paraglide/runtime.js';
import recording from '../src/kernel/recorded/my-realms.json';
import { formatMyRealmsCurrent } from '../src/community/my-realms-native';
import type { MyRealmsCurrentRow } from '../src/community/my-realms-current/contract';

// Supplied-page presentation examples; these establish no native admission or lifetime evidence.
type Locale = (typeof locales)[number];
const examples = ['en', 'zh-Hant'] as const;
const cursor = 'opaque-empty-page.cursor?next=2&keep=%2F';
const recordedRows = formatMyRealmsCurrent(recording).realms;

function currentRow(index: number, name: string, description: string): MyRealmsCurrentRow {
  const source = recordedRows[0];
  if (!source) throw new Error('The refreshed My Realms recording needs a current row.');
  const realmId = `0192f3a0-6c1e-7b2a-9d4e-${String(index + 1).padStart(12, '0')}`;
  const replacePath = (action: MyRealmsCurrentRow['current']['actions']['enter'], suffix: string) =>
    action.state === 'available' ? { ...action, path: `/v1/realms/${realmId}${suffix}` } : action;
  return {
    ...source,
    realmId,
    name,
    current: {
      ...source.current,
      description,
      destination: { ...source.current.destination, realmId },
      actions: {
        ...source.current.actions,
        enter: replacePath(source.current.actions.enter, ''),
        manage: replacePath(source.current.actions.manage, '/settings'),
        leave: replacePath(source.current.actions.leave, '/membership'),
      },
    },
  };
}

const populated: MyRealmsPage = {
  signedIn: true,
  realms: recordedRows,
  next: cursor,
};

async function render(pages: readonly MyRealmsPage[], locale: Locale, dir: 'ltr' | 'rtl' = 'ltr') {
  const root = createRootRoute({ component: Outlet });
  const route = createRoute({
    getParentRoute: () => root,
    path: '/realms',
    component: () =>
      createElement(
        'main',
        { dir, lang: locale },
        pages.map((page, index) => createElement(MyRealmsPageView, { key: index, page })),
      ),
  });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    isServer: true,
    context: { queryClient: new QueryClient() },
    history: createMemoryHistory({ initialEntries: [`/${locale}/realms`] }),
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url).href,
      output: ({ url }) => localizeUrl(url, { locale }).href,
    },
  });
  const previous = getLocale;
  overwriteGetLocale(() => locale);
  try {
    await router.load();
    return renderToString(createElement(RouterProvider, { router }));
  } finally {
    overwriteGetLocale(previous);
  }
}

function rowsIn(markup: string) {
  return [...markup.matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/gu)].map((match) => match[0]);
}

function continuation(markup: string, locale: Locale, expectedCursor: string) {
  const nav = markup
    .match(/<nav\b[^>]*>[\s\S]*?<\/nav>/gu)
    ?.find((html) => html.includes(`aria-label="${m.realms_heading({}, { locale })}"`));
  expect(nav).toBeDefined();
  const links = [...(nav ?? '').matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gu)];
  expect(links).toHaveLength(1);
  const attributes = links[0]![1]!;
  expect(attributes).toContain('rel="next"');
  expect(attributes).toContain(
    'aria-label="' +
      [
        m.search_window_next({}, { locale }),
        m.library_window_number({ page: 2 }, { locale }),
        m.realms_heading({}, { locale }),
      ].join(' · ') +
      '"',
  );
  const href = attributes.match(/\bhref="([^"]+)"/u)?.[1];
  expect(href).toBeTruthy();
  const url = new URL(href!.replaceAll('&amp;', '&'), 'https://rezics.example');
  expect(url.pathname).toBe(`/${locale}/realms`);
  expect([...url.searchParams.keys()]).toEqual(['cursor']);
  expect(url.searchParams.get('cursor')).toBe(expectedCursor);
  expect(url.hash).toBe('');
  expect(attributes).not.toMatch(/\b(?:disabled|aria-disabled|tabindex|onclick|role)=/iu);
}

test('sparse My Realms pages offer continuation without claiming the reader has no communities', async () => {
  for (const locale of locales) {
    const markup = await render([{ signedIn: true, realms: [], next: cursor }], locale);
    const message = m.realm_list_details_sparse_page_empty({}, { locale });
    expect(message.trim().length).toBeGreaterThan(0);
    expect(markup).toContain(message);
    expect(markup).not.toContain(m.realms_empty({}, { locale }));
    expect(markup).not.toMatch(/<(?:ul|img|picture|source)\b/iu);
    continuation(markup, locale, cursor);
  }
});

test('a final empty supplied page retains the original empty copy and has no continuation', async () => {
  for (const locale of locales) {
    const markup = await render([{ signedIn: true, realms: [], next: null }], locale);
    expect(markup).toContain(m.realms_empty({}, { locale }));
    expect(markup).not.toContain(m.realm_list_details_sparse_page_empty({}, { locale }));
    expect(markup).not.toContain('rel="next"');
    expect(markup).not.toMatch(/<(?:nav|a|li)\b/iu);
  }
});

test('populated supplied pages preserve current identity and advice with continuation only when supplied', async () => {
  for (const locale of examples)
    for (const next of [cursor, null]) {
      const markup = await render([{ ...populated, next }], locale);
      const rows = rowsIn(markup);
      expect(rows).toHaveLength(populated.realms.length);
      rows.forEach((row, index) => {
        const realm = populated.realms[index]!;
        expect(row).toContain(`>${realm.name}<`);
        if (realm.current.description) expect(row).toContain(`>${realm.current.description}</p>`);
        const membership = realm.current.viewer.membership;
        if (membership.state !== 'member') throw new Error('Expected the recorded membership.');
        const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
          new Date(membership.since),
        );
        expect(row).toContain(m.rw_directory_joined_on({ date }, { locale }));
        expect(row).not.toContain(membership.reservationId);
        expect(row).not.toContain(membership.transactionId);
        expect(row).toContain(`href="/${locale}/realms/${realm.realmId}"`);
        expect(row).not.toContain(`/realms/${realm.realmId}/members`);
        expect(row).toContain(
          m.my_realms_action_prohibited({ action: m.my_realms_manage({}, { locale }) }, { locale }),
        );
        expect(row).toContain(m.my_realms_leave_owner({}, { locale }));
        expect(row).not.toContain('<button');
      });
      expect(markup).not.toContain(m.realms_empty({}, { locale }));
      expect(markup).not.toContain(m.realm_list_details_sparse_page_empty({}, { locale }));
      if (next) continuation(markup, locale, next);
      else {
        expect(markup).not.toContain(`<nav aria-label="${m.realms_heading({}, { locale })}"`);
        expect(markup).not.toContain('rel="next"');
      }
    }
});

test('long supplied text and multiple instances keep distinct labeled communities', async () => {
  const longPage: MyRealmsPage = {
    signedIn: true,
    realms: Array.from({ length: 20 }, (_, index) =>
      currentRow(
        index + 1,
        `Readers ${index} ${'LongCommunityTitle'.repeat(12)} 共讀社群`,
        `${'Shared reading notes and patient discussion. '.repeat(12)}${'閱讀筆記'.repeat(40)}`,
      ),
    ),
    next: cursor,
  };
  for (const locale of examples) {
    const markup = await render([longPage, { ...longPage, next: null }], locale, 'rtl');
    const rows = rowsIn(markup);
    expect(rows).toHaveLength(40);
    const ids = rows.map((row, index) => {
      const heading = row.match(/<h2\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/u);
      expect(heading).not.toBeNull();
      const id = heading![1]!;
      expect(row).toContain(`aria-labelledby="${id}"`);
      expect(heading![2]!.replace(/<[^>]+>/gu, '')).toBe(longPage.realms[index % 20]!.name);
      expect(row).toContain(`>${longPage.realms[index % 20]!.current.description}</p>`);
      return id;
    });
    expect(new Set(ids).size).toBe(40);
    continuation(markup, locale, cursor);
  }
});
