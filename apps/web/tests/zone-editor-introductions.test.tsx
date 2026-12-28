import { expect, test } from 'bun:test';
import { UI_LOCALES } from '@rezics/composition';
import { renderToStaticMarkup } from 'react-dom/server';
import { fieldGuidance } from '../src/features/zones/editor/error-guidance';
import { zoneEditorFixture } from '../src/stories/zones/owner-workspace/zone-editor-fixture';
import { ZoneIntroductionFields } from '../src/features/zones/editor/introduction-fields';
import { ZoneEditorSession } from '../src/features/zones/editor/model';

test('Zone introduction edits retain other locales and use ordinary revisioned configuration saves', async () => {
  const fixture = zoneEditorFixture();
  const editor = new ZoneEditorSession(fixture.transport, fixture.initial);
  const original = fixture.current();
  editor.editIntroduction('de', ' \n ');
  expect(editor.dirty()).toBe(false);
  editor.editIntroduction('en', 'An introduction for readers.');
  editor.editIntroduction('zh-Hant', '一起細讀。');
  await editor.save();
  const first = fixture.current();
  expect(first.configuration).toEqual({
    ...original.configuration,
    introductions: { en: 'An introduction for readers.', 'zh-Hant': '一起細讀。' },
  });
  expect(editor.dirty()).toBe(false);

  const draft = structuredClone(editor.snapshot().draft!);
  draft.configuration.labels.en = 'A new Zone name';
  editor.edit(draft);
  await editor.save();
  const second = fixture.current();
  expect(second.configuration.labels.en).toBe('A new Zone name');
  expect(second.configuration.introductions).toEqual(first.configuration.introductions);

  editor.editIntroduction('en', ' \n ');
  await editor.save();
  const third = fixture.current();
  expect(third.configuration.introductions).toEqual({ 'zh-Hant': '一起細讀。' });
  editor.editIntroduction('zh-Hant', '');
  await editor.save();
  expect(fixture.current().configuration).not.toHaveProperty('introductions');
  expect(editor.dirty()).toBe(false);
  expect(fixture.calls.filter(({ method }) => method === 'PUT').map(({ headers }) => headers.get('if-match'))).toEqual(
    [original, first, second, third].map(({ zone }) => `"${zone.revision}"`),
  );
});

test('the owner introduction fields label every locale and target the exact invalid translation', async () => {
  const fixture = zoneEditorFixture();
  const editor = new ZoneEditorSession(fixture.transport, fixture.initial);
  editor.editIntroduction('zh-Hant', '<p>Invalid</p>');
  await editor.save();
  const { draft, violations } = editor.snapshot();
  expect(violations).toEqual([{ pointer: '/introductions/zh-Hant', code: 'unsafe' }]);
  expect(fixture.calls.some(({ method }) => method === 'PUT')).toBe(false);
  expect(fieldGuidance(violations[0]!, draft, 'zh-Hant').target).toEqual({ id: 'zone-introduction-zh-Hant' });
  const html = renderToStaticMarkup(
    <ZoneIntroductionFields
      introductions={draft?.configuration.introductions}
      locale="zh-Hant"
      primaryLanguage="en"
      disabled={false}
      descriptions={{ 'zone-introduction-zh-Hant': 'localized-issue' }}
      onChange={() => {}}
    />,
  );
  expect(html).toContain('目錄介紹');
  for (const locale of UI_LOCALES) {
    expect(html).toContain(`for="zone-introduction-${locale}"`);
    expect(html).toContain(`lang="${locale}"`);
  }
  expect(html).toContain('aria-describedby="zone-introductions-help localized-issue"');
  expect(html).toContain('&lt;p&gt;Invalid&lt;/p&gt;');
});
