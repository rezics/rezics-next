import { SavedQueryConditionInput } from '../src/search/saved-query-condition-input';
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { savedRuleReadyId, savedRuleUnavailableId } from '../src/kernel/fake/collection-rules';
import { CollectionRuleEditor } from '../src/library/collections/editor/rules/collection-rule-editor';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, setLocale } from '../src/paraglide/runtime.js';

test('saved-rule preview answers the delivered GET schema and refuses invented write or member execution', async () => {
  const fetch = createStoryRecordedKernelFetch();
  const rule = await fetch(`http://kernel.local/v1/collections/${savedRuleReadyId}/rule`);
  expect(rule.status).toBe(200);
  const body = (await rule.json()) as { rule: Record<string, unknown>; collection?: unknown };
  expect(body.collection).toBeUndefined();
  expect(body.rule).toMatchObject({
    filter: { and: [{ owner: { presence: true } }, { type: { in: ['schema:Book'] } }] },
    sort: 'id',
    revision: 1,
    collectionRevision: 1,
    sourceGeneration: '1',
  });
  expect(String(body.rule.releaseDigest)).toMatch(/^sha256:/);
  const collection = await fetch(`http://kernel.local/v1/collections/${savedRuleReadyId}`);
  expect(collection.status).toBe(200);
  const metadata = (await collection.json()) as { collection: Record<string, unknown> };
  expect(metadata.collection).toMatchObject({
    id: savedRuleReadyId,
    title: 'Private saved definition',
    membershipKind: 'dynamic',
  });
  expect(metadata.collection).not.toHaveProperty('rule');
  expect(metadata.collection).not.toHaveProperty('filter');
  expect((await fetch(`http://kernel.local/v1/collections/${savedRuleReadyId}/rule`, { method: 'PUT' })).status).toBe(
    503,
  );
  expect((await fetch(`http://kernel.local/v1/collections/${savedRuleReadyId}/members`)).status).not.toBe(200);
  expect((await fetch(`http://kernel.local/v1/collections/${savedRuleUnavailableId}/rule`)).status).toBe(503);
});

test('refused rule bodies render only the localized refusal and retry without an editable definition', () => {
  const previous = getLocale();
  try {
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      for (const state of ['denied', 'unavailable'] as const) {
        const html = renderToStaticMarkup(
          createElement(CollectionRuleEditor, {
            ConditionInput: SavedQueryConditionInput,
            page: { state },
            viewerId: 'owner',
            collectionId: 'saved',
            admitted: ['collection_rule.get', 'collection_rule.update'],
            csrfToken: 'current-csrf',
            save: async () => ({ ok: false, reason: 'unavailable' }),
            reload: async () => ({ state }),
          }),
        );
        const expectedMessage = state === 'denied' ? m.library_rule_denied() : m.library_rule_unavailable();
        const otherMessage = state === 'denied' ? m.library_rule_unavailable() : m.library_rule_denied();
        expect(html).toContain('role="alert"');
        expect(html).toContain(renderToStaticMarkup(createElement('p', null, expectedMessage)));
        expect(html).not.toContain(renderToStaticMarkup(createElement('p', null, otherMessage)));
        expect(html).toContain(m.library_follow_retry());
        expect(html).not.toMatch(/<(?:form|input|select|textarea|a)\b/);
        expect(html).not.toContain(m.library_rule_members());
      }
    }
  } finally {
    setLocale(previous, { reload: false });
  }
});
