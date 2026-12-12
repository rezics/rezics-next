import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { performanceAmbientTree } from './performance-ambient';
import {
  decodeInboxNotice,
  decodeInboxPage,
  inboxOpenHref,
  nativeInboxEnvelope,
  resolveInboxItems,
} from '../src/inbox/inbox-decode';
import { inboxNoticeSummary } from '../src/inbox/notice-summary';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, localizeHref, setLocale } from '../src/paraglide/runtime.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { InboxRows } = await import('../src/inbox/inbox-page');
const { InboxNoticeDetailView } = await import('../src/inbox/inbox-notice-detail');
const { inboxContent } = await import('../src/inbox/adapters/presentation');

const notice = {
  id: 'notice-1',
  kind: 'moderation_decision',
  createdAt: '2026-11-03T10:00:00.000Z',
  unread: true,
  actorId: null,
  threadId: null,
  postId: null,
  decisionId: 'decision-1',
  reportId: null,
  actor: { state: 'system', displayName: 'Moderation team', handle: null, avatar: null, avatarUrl: null },
  target: { state: 'withheld', threadId: null, postId: null, boardId: null, threadTitle: null, boardTitle: null },
  summary: 'a manuscript restriction was recorded',
  actions: {
    open: { kind: 'moderation_decision', decisionId: 'decision-1' },
    markSeen: { method: 'POST', path: '/v1/accounts/alice/notifications/notice-1:markSeen' },
  },
} as const;

function unexpectedThread() {
  throw new Error('A private decision has no discussion destination');
}

test('the inbox and notice detail retain the private decision after erasure in every locale', async () => {
  const original = getLocale();
  try {
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      const href = localizeHref('/moderation/decisions/decision-1');
      for (const [summary, expected] of [
        [notice.summary, m.inbox_notice_manuscript_restricted()],
        ['the manuscript decision was reversed', m.decision_appeal_reversed()],
        ['the manuscript decision was upheld', m.decision_appeal_upheld()],
      ] as const) {
        const item = { ...notice, summary };
        const page = decodeInboxPage(nativeInboxEnvelope([item], null, 'alice'), 'alice');
        const resolved = await resolveInboxItems(page, unexpectedThread);
        const row = resolved.items[0]!;
        expect(row).toMatchObject({ unavailable: true, href, threadId: null, postId: null });
        expect(row.context).toBeUndefined();
        expect(inboxNoticeSummary(row)).toBe(expected);
        const detail = decodeInboxNotice({ viewer: { state: 'current' }, notice: item }, 'alice', item.id);
        expect(inboxOpenHref(detail, unexpectedThread)).toBe(href);
        expect(inboxNoticeSummary(detail)).toBe(expected);
        for (const view of [
          createElement(InboxRows, { content: inboxContent, page: resolved }),
          createElement(InboxNoticeDetailView, { content: inboxContent, notice: detail, selection: 'all' }),
        ]) {
          const markup = renderToStaticMarkup(performanceAmbientTree(view));
          expect(markup).toContain(expected);
          expect(markup).toContain(`href="${href}"`);
          expect(markup).not.toMatch(/href="[^"]*\/(threads|audiences|studio|books)\b/);
        }
      }
    }
  } finally {
    setLocale(original, { reload: false });
  }
});

test('neither a summary nor a discussion target can authorize a different destination', () => {
  const withoutAction = { ...notice, actions: { ...notice.actions, open: null } };
  expect(inboxOpenHref(withoutAction, unexpectedThread)).toBeUndefined();
  expect(inboxNoticeSummary({ kind: 'mention', summary: notice.summary })).toBe(notice.summary);
  expect(inboxNoticeSummary({ kind: notice.kind, summary: 'Separate review text' })).toBe('Separate review text');

  for (const item of [
    { ...notice, decisionId: 'another-decision' },
    { ...notice, reportId: 'another-report' },
    {
      ...notice,
      threadId: 'unrelated',
      target: { ...notice.target, state: 'available', threadId: 'unrelated' },
      actions: { ...notice.actions, open: { kind: 'thread', threadId: 'unrelated' } },
    },
  ] as const) {
    expect(inboxOpenHref(item, unexpectedThread)).toBeUndefined();
    expect(() => decodeInboxNotice({ viewer: { state: 'current' }, notice: item }, 'alice', item.id)).toThrow();
    expect(() => decodeInboxPage(nativeInboxEnvelope([item], null, 'alice'), 'alice')).toThrow();
  }
});
