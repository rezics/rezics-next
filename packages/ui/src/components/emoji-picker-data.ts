import { emojiDatasets } from '#emoji-picker-datasets';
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

export type EmojiPickerLocale = keyof typeof emojiDatasets;

export function emojiPickerLocale(locale: string): EmojiPickerLocale {
  const normalized = locale.toLowerCase();
  const localeKey = /^zh-(?:hant|hk|mo|tw)(?:-|$)/.test(normalized) ? 'zh-hant' : (normalized.split('-')[0] ?? '');
  return Object.hasOwn(emojiDatasets, localeKey) ? (localeKey as EmojiPickerLocale) : 'en';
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
  const dataLocale = emojiPickerLocale(locale);
  const cached = loaded.get(dataLocale);
  if (cached) return cached;
  const pending = emojiDatasets[dataLocale]().then(([source, translation]) => {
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
    return { locale: dataLocale, emojis, categories, skinTones };
  });
  loaded.set(dataLocale, pending);
  void pending.catch(() => loaded.delete(dataLocale));
  return pending;
}
