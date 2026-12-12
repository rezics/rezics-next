import { afterAll, expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AxeBuilder from '@axe-core/playwright';
import { chromium, type Browser } from 'playwright';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, setLocale } from '../src/paraglide/runtime.js';
import { performanceAmbientTree } from './performance-ambient';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { InboxRows } = await import('../src/inbox/inbox-page');
const { inboxContent } = await import('../src/inbox/adapters/presentation');
type Item = import('../src/inbox/inbox-read').ResolvedInboxPage['items'][number];

const timestamp = '2026-10-29T10:00:00.000Z';
const linked: Item = {
  id: 'linked',
  reportId: null,
  kind: 'reply',
  actorId: 'momo',
  unread: true,
  text: 'A reply from Momo',
  href: '/threads/one',
  unavailable: false,
  createdAt: timestamp,
  threadId: null,
  postId: null,
  decisionId: null,
};
const plain: Item = {
  id: 'plain',
  kind: 'moderation_decision',
  actorId: null,
  reportId: 'report-1',
  unread: false,
  text: 'A notice without a destination',
  unavailable: false,
  createdAt: timestamp,
  threadId: null,
  postId: null,
  decisionId: null,
};
const unavailable: Item = {
  id: 'unavailable',
  reportId: null,
  kind: 'moderation_decision',
  actorId: null,
  unread: false,
  text: 'A private item is unavailable',
  unavailable: true,
  createdAt: timestamp,
  threadId: null,
  postId: null,
  decisionId: null,
};

function markup(items: Item[]) {
  return renderToStaticMarkup(
    performanceAmbientTree(createElement(InboxRows, { content: inboxContent, page: { items, next: null } })),
  );
}

let browser: Promise<Browser> | undefined;
async function inboxContext() {
  const instance = await (browser ??= chromium.launch());
  return instance.newContext();
}
afterAll(async () => (await browser)?.close());

test('the inbox list has no accessibility violations', async () => {
  const context = await inboxContext();
  try {
    const page = await context.newPage();
    await page.setContent(
      `<html lang="en"><head><title>Inbox</title></head><body><main><h1>Inbox</h1>${markup([linked, plain, unavailable])}</main></body></html>`,
    );
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  } finally {
    await context.close();
  }
});

test('InboxRows preserves complete localized information and announces the exact date once for linked plain and unavailable notices', async () => {
  const previousLocale = getLocale();
  const linkedWithActor: Item = { ...linked, actorName: '桃子' };
  const privateUnavailable: Item = {
    ...unavailable,
    unread: true,
    actorId: 'stale-private-actor',
    actorName: 'Stale private name',
    href: '/threads/stale-private-target',
    text: 'Stale private text',
  };
  const mention: Item = {
    ...linked,
    id: 'read-mention',
    kind: 'mention',
    actorName: 'あおい',
    unread: false,
    summary: 'mentioned you',
    href: '/threads/two',
  };
  const items: Item[] = [linkedWithActor, mention, plain, privateUnavailable];
  const context = await inboxContext();
  try {
    const page = await context.newPage();
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      const date = new Intl.DateTimeFormat(locale, {
        dateStyle: 'full',
        timeStyle: 'long',
        timeZone: 'UTC',
      }).format(new Date(timestamp));

      const html = markup(items);
      expect(html).not.toContain('stale-private');
      expect(html).not.toContain('Stale private');
      await page.setContent(`<html lang="${locale}"><body>${html}</body></html>`);

      const rows = page.getByRole('listitem');
      expect(await rows.count()).toBe(items.length);
      expect(await page.getByRole('link').count()).toBe(2);

      for (const [index, item] of items.entries()) {
        const row = rows.nth(index);
        const title = item.unavailable
          ? m.inbox_unavailable_item()
          : item === mention
            ? m.inbox_notice_mention_summary()
            : item.text;
        const actor = item.unavailable
          ? m.inbox_actor_unknown()
          : item.actorName || (item.actorId ? m.inbox_actor_unknown() : m.inbox_actor_moderation());
        const readState = item.unread ? m.inbox_notice_unread() : m.inbox_notice_read();
        expect(await row.getByRole('heading', { level: 2, name: title, exact: true }).count()).toBe(1);
        const relativeTime = row.locator('time:visible').first();
        expect(await relativeTime.isVisible()).toBe(true);
        const relativeLabel = (await relativeTime.innerText()).trim();
        expect(relativeLabel).not.toBe('');
        const snapshot = await row.ariaSnapshot();
        expect(snapshot).not.toContain(relativeLabel);
        expect(snapshot.split(date)).toHaveLength(2);

        if (item.href && !item.unavailable) {
          const link = row.getByRole('link');
          expect(await link.getAttribute('href')).toBe(item.href);
          const expected = [title, actor, readState, date];
          if (item.kind === 'reply') expected.push(m.inbox_kind_reply());
          for (const part of expected) expect(await row.getByRole('link', { name: part }).count()).toBe(1);
        } else {
          expect(await row.getByRole('link').count()).toBe(0);
          expect(snapshot).toContain(actor);
          expect(snapshot).toContain(m.inbox_kind_moderation());
          expect(snapshot).toContain(readState);
        }
      }
    }
  } finally {
    try {
      await context.close();
    } finally {
      setLocale(previousLocale, { reload: false });
    }
  }
});
