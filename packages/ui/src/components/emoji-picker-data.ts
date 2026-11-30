import type { EmojiData, EmojiDetails, SkinTone } from 'frimousse';

type EmojibaseSkin = { emoji: string; tone?: number | readonly number[] };
type EmojibaseEntry = {
  emoji: string;
  label: string;
  group?: number;
  version: number;
  tags?: string[];
  skins?: readonly EmojibaseSkin[];
};
type EmojibaseMessages = {
  groups: { key: string; message: string; order: number }[];
  skinTones: { key: string; message: string }[];
};

const datasets = {
  de: () => Promise.all([import('emojibase-data/de/data.json'), import('emojibase-data/de/messages.json')]),
  en: () => Promise.all([import('emojibase-data/en/data.json'), import('emojibase-data/en/messages.json')]),
  es: () => Promise.all([import('emojibase-data/es/data.json'), import('emojibase-data/es/messages.json')]),
  fr: () => Promise.all([import('emojibase-data/fr/data.json'), import('emojibase-data/fr/messages.json')]),
  ja: () => Promise.all([import('emojibase-data/ja/data.json'), import('emojibase-data/ja/messages.json')]),
  ko: () => Promise.all([import('emojibase-data/ko/data.json'), import('emojibase-data/ko/messages.json')]),
  zh: () => Promise.all([import('emojibase-data/zh/data.json'), import('emojibase-data/zh/messages.json')]),
  'zh-hant': () =>
    Promise.all([import('emojibase-data/zh-hant/data.json'), import('emojibase-data/zh-hant/messages.json')]),
};

export type EmojiPickerLocale = keyof typeof datasets;

export function emojiPickerLocale(locale: string): EmojiPickerLocale {
  const normalized = locale.toLowerCase();
  const base = normalized.split('-')[0] ?? '';
  if (/^zh-(?:hant|hk|mo|tw)(?:-|$)/.test(normalized)) return 'zh-hant';
  return Object.hasOwn(datasets, base) ? (base as EmojiPickerLocale) : 'en';
}

const skinKeys = ['light', 'medium-light', 'medium', 'medium-dark', 'dark'] as const;
type Tone = Exclude<SkinTone, 'none'>;

function localEmoji(entry: EmojibaseEntry & { group: number }): EmojiDetails {
  const skins: Partial<Record<Tone, string>> = {};
  const aliases: string[] = [];
  for (const skin of entry.skins ?? []) {
    const key = typeof skin.tone === 'number' ? skinKeys[skin.tone - 1] : undefined;
    if (key) skins[key] = skin.emoji;
    else aliases.push(skin.emoji);
  }
  return {
    emoji: entry.emoji,
    label: entry.label,
    category: entry.group,
    version: entry.version,
    tags: entry.tags ?? [],
    ...(skinKeys.every((key) => skins[key]) ? { skins: skins as Record<Tone, string> } : {}),
    ...(aliases.length ? { aliases } : {}),
  };
}

const loaded = new Map<EmojiPickerLocale, Promise<EmojiData>>();

/** A trusted, same-origin module per interface locale. No query or data request reaches a third-party CDN. */
export function loadPickerEmoji(locale: EmojiPickerLocale): Promise<EmojiData> {
  const cached = loaded.get(locale);
  if (cached) return cached;
  const pending = datasets[locale]().then(([source, translation]) => {
    const entries: readonly EmojibaseEntry[] = source.default;
    const messages: EmojibaseMessages = translation.default;
    const categories = messages.groups
      .filter((group) => group.key !== 'component')
      .map((group) => ({ index: group.order, label: group.message }));
    const visibleGroups = new Set(categories.map(({ index }) => index));
    const emojis = entries.flatMap((entry) =>
      entry.group !== undefined && visibleGroups.has(entry.group) ? [localEmoji({ ...entry, group: entry.group })] : [],
    );
    const toneByKey = new Map(messages.skinTones.map(({ key, message }) => [key, message]));
    const skinTones = Object.fromEntries(skinKeys.map((key) => [key, toneByKey.get(key) ?? key])) as Record<
      Tone,
      string
    >;
    return { locale, emojis, categories, skinTones };
  });
  loaded.set(locale, pending);
  void pending.catch(() => loaded.delete(locale));
  return pending;
}
