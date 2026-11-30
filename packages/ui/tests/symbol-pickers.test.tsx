import { expect, test } from 'bun:test';
import { emojiPickerLocale, loadPickerEmoji } from '../src/components/emoji-picker-data';
import { defineIconCatalogue } from '../src/components/icon-picker';

test('local emoji data preserves Unicode sequences, skins and supported interface locales', async () => {
  expect(emojiPickerLocale('zh-Hant-HK')).toBe('zh-hant');
  expect(emojiPickerLocale('zh-TW')).toBe('zh-hant');
  expect(emojiPickerLocale('zh-Hans')).toBe('zh');
  expect(emojiPickerLocale('es-MX')).toBe('es');
  expect(emojiPickerLocale('toString')).toBe('en');
  const en = loadPickerEmoji('en');
  expect(loadPickerEmoji('en')).toBe(en);
  const [english, chinese] = await Promise.all([en, loadPickerEmoji('zh-hant')]);
  const find = (data: typeof english, emoji: string) => data.emojis.find((entry) => entry.emoji === emoji);
  expect(find(english, '👍')?.skins?.medium).toBe('👍🏽');
  expect(find(english, '#️⃣')?.label).toContain('keycap');
  expect(find(english, '🇯🇵')?.label).toContain('Japan');
  expect(find(english, '👩‍🚀')).toBeDefined();
  expect(find(chinese, '❤️')?.label).not.toBe(find(english, '❤️')?.label);
  expect(find(chinese, '❤️')?.label).not.toBeUndefined();
});

test('icon readback admits exactly installed stable references', () => {
  const heart = { id: 'lucide:heart', label: 'Heart', glyph: <svg /> } as const;
  const catalogue = defineIconCatalogue([heart]);
  expect(catalogue.options.map(({ id }) => id)).toEqual(['lucide:heart']);
  expect(catalogue.resolve('lucide:heart')).toEqual(heart);
  for (const unknown of [
    null,
    { id: 'lucide:heart' },
    'LUCIDE:HEART',
    'lucide:book',
    'constructor',
    'data:image/svg+xml',
  ])
    expect(catalogue.resolve(unknown)).toBeUndefined();
  expect(() => defineIconCatalogue([heart, heart])).toThrow(RangeError);
  expect(() => defineIconCatalogue([{ ...heart, id: '<svg>' }])).toThrow(RangeError);
});
