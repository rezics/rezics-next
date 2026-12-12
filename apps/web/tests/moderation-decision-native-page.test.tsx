import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient, SESSION_HEADER } from '@rezics/client';
import { m } from '../src/paraglide/messages.js';
import { pendingDecisionId, routes as decisionFixtures } from '../src/kernel/fake/moderation-decisions';
import { getLocale, locales, setLocale } from '../src/paraglide/runtime.js';
import {
  decisionNow,
  openDecision,
  resolvedDecision,
  unsupportedDecision,
} from '../src/stories/moderation/decisions/fixtures';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { DecisionPageView } = await import('../src/moderation/decision-page');
const { loadDecisionPage, decisionReadAdapters } = await import('../src/moderation/decision-read');
const { loadOwnAppealStatus } = await import('../src/moderation/own-appeal-status-read');

test('decision receipts survive concealed or unavailable target context in every locale', async () => {
  const restored = resolvedDecision('reversed').decision;
  const originalLocale = getLocale();
  let calls = 0;
  try {
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      for (const state of ['available', 'concealed', 'unavailable'] as const) {
        const response = { ...restored, targetContext: state === 'available' ? restored.targetContext : { state } };
        const client = createKernelClient('https://kernel.test', {
          fetch: async (url, init) => {
            expect(String(url)).toBe(`https://kernel.test/v1/moderation-decisions/${restored.id}`);
            expect(new Headers(init?.headers).get('authorization')).toBe('Bearer original');
            calls++;
            return Response.json(response, { headers: { [SESSION_HEADER]: 'opaque-final-native-source' } });
          },
        });
        const page = await loadDecisionPage(
          restored.id,
          decisionReadAdapters(client, 'Bearer original'),
          openDecision.viewerId,
        );
        expect(page).not.toBeNull();
        expect(JSON.stringify(page)).not.toContain('opaque-final-native-source');
        const markup = renderToStaticMarkup(createElement(DecisionPageView, { page: page!, now: decisionNow }));
        expect(markup).toContain(restored.statement);
        expect(markup).toContain(m.decision_appeal_reversed());
        if (state === 'available') {
          expect(markup).toContain('Current context after reversal');
          expect(markup).toContain(`/${locale}/threads/original-thread/`);
          expect(markup).toContain(`?post=${restored.targetId}`);
          expect(markup).not.toContain('/realms/current-board');
        } else {
          expect(markup).toContain(
            state === 'concealed' ? m.decision_target_concealed() : m.decision_target_context_unavailable(),
          );
          expect(markup).not.toContain('Current context after reversal');
          expect(markup).not.toContain('/threads/');
        }
        expect(markup).not.toContain('appeal-statement');
      }
    }
    expect(calls).toBe(locales.length * 3);
  } finally {
    setLocale(originalLocale, { reload: false });
  }
});

test('only native permitted advice and browser admission admit appeals regardless of authorship, readability or browser time', () => {
  for (const page of [
    openDecision,
    unsupportedDecision,
    ...(['not_affected_author', 'already_appealed', 'deadline_passed', 'command_unavailable'] as const).map(
      (reason) => ({
        ...openDecision,
        decision: {
          ...openDecision.decision,
          viewer: { ...openDecision.decision.viewer, appeal: { state: 'unavailable' as const, reason } },
        },
      }),
    ),
  ]) {
    for (const admitted of [true, false]) {
      const markup = renderToStaticMarkup(
        createElement(DecisionPageView, {
          page,
          now: Date.parse('2036-01-01'),
          canCommand: () => admitted,
          onAppeal: async () => ({ state: 'denied' }),
          onRefresh: async () => page,
        }),
      );
      expect(markup.includes('appeal-statement')).toBe(page.decision.viewer.appeal.state === 'permitted' && admitted);
      expect(markup).toContain(page.decision.statement);
      if (page === unsupportedDecision) expect(markup).toContain(m.decision_appeal_unsupported());
    }
  }
});

test('served decision fixtures retain readable concealed receipts with native advice and a final source header', async () => {
  for (const state of ['open', 'pending', 'expired']) {
    const id = state === 'pending' ? pendingDecisionId : `decision-${state}`;
    const client = createKernelClient('https://kernel.test', {
      fetch: async (url, init) => {
        const request = new Request(String(url), init);
        const recording = (await decisionFixtures[0]!.story!({
          request,
          recordings: {},
          match: /^\/v1\/moderation-decisions\/([^/]+)$/.exec(new URL(request.url).pathname),
        }))!;
        const { status, headers, ...body } = recording;
        return Response.json(body, { status, headers: headers as HeadersInit });
      },
    });
    const page = await loadDecisionPage(id, decisionReadAdapters(client, 'Bearer fixture'), 'fixture-author');
    expect(page?.decision.viewer.appeal.state).toBe(state === 'open' ? 'permitted' : 'unavailable');
    expect(page?.decision.targetContext.state).toBe('concealed');
    expect(page?.nativeSourceFingerprint).toHaveLength(64);
    expect(JSON.stringify(page)).not.toContain('illustrative-decision-source');
    const markup = renderToStaticMarkup(createElement(DecisionPageView, { page: page!, now: decisionNow }));
    expect(markup).toContain(page!.decision.statement);
    expect(markup).toContain(m.decision_target_concealed());
    expect(markup).not.toContain('/posts/decision-post');
  }
});

test('the installed appeal receipt reader requests the exact ID and accepts only the paired current outcome', async () => {
  const selection = {
    id: '01a17a3b-0884-721b-91ef-d7ffd7bb58f3',
    decisionId: '01a17a3b-0884-721b-91ef-d7ffd7bb58f4',
  };
  let body: unknown;
  let status = 200;
  let anchored = true;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      expect(request.method).toBe('GET');
      expect(new URL(request.url).pathname).toBe(`/v1/moderation-appeals/${selection.id}`);
      expect(request.headers.get('authorization')).toBe('Bearer owner');
      expect(request.cache).toBe('no-store');
      return Response.json(body, { status, headers: anchored ? { [SESSION_HEADER]: 'opaque-appeal-position' } : {} });
    },
  });
  for (const outcome of ['pending', 'upheld', 'reversed'] as const) {
    body = { ...selection, status: outcome };
    expect(await loadOwnAppealStatus(client, selection, 'Bearer owner')).toBe(outcome);
  }
  for (const malformed of [
    { ...selection, id: selection.decisionId, status: 'upheld' },
    { ...selection, decisionId: selection.id, status: 'reversed' },
    { ...selection, status: 'internal-review' },
  ]) {
    body = malformed;
    expect(await loadOwnAppealStatus(client, selection, 'Bearer owner')).toBeNull();
  }
  anchored = false;
  body = { ...selection, status: 'upheld' };
  expect(await loadOwnAppealStatus(client, selection, 'Bearer owner')).toBeNull();
  status = 404;
  body = { code: 'not_found' };
  expect(await loadOwnAppealStatus(client, selection, 'Bearer owner')).toBeNull();
});

test('only the affected author sees the exact status control in their existing decision receipt', () => {
  const source = resolvedDecision('upheld');
  for (const affectedAuthor of [true, false]) {
    const page = {
      ...source,
      readerOrigin: { subject: 'author', csrfFingerprint: 'prepared-reader' },
      decision: { ...source.decision, viewer: { ...source.decision.viewer, affectedAuthor } },
    };
    const markup = renderToStaticMarkup(createElement(DecisionPageView, { page, now: decisionNow }));
    expect(markup.includes(m.decision_current_readback())).toBe(affectedAuthor);
    expect(markup).toContain(m.decision_appeal_upheld());
  }
});
