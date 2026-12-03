import { englishEmojiDataset } from './emoji-picker-datasets-english.ts';

export const emojiDatasets = {
  de: () => Promise.all([import('emojibase-data/de/data.json'), import('emojibase-data/de/messages.json')]),
  en: englishEmojiDataset,
  es: () => Promise.all([import('emojibase-data/es/data.json'), import('emojibase-data/es/messages.json')]),
  fr: () => Promise.all([import('emojibase-data/fr/data.json'), import('emojibase-data/fr/messages.json')]),
  ja: () => Promise.all([import('emojibase-data/ja/data.json'), import('emojibase-data/ja/messages.json')]),
  ko: () => Promise.all([import('emojibase-data/ko/data.json'), import('emojibase-data/ko/messages.json')]),
  zh: () => Promise.all([import('emojibase-data/zh/data.json'), import('emojibase-data/zh/messages.json')]),
  'zh-hant': () =>
    Promise.all([import('emojibase-data/zh-hant/data.json'), import('emojibase-data/zh-hant/messages.json')]),
};
