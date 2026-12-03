export const englishEmojiDataset = () =>
  Promise.all([import('emojibase-data/en/data.json'), import('emojibase-data/en/messages.json')]);

export const emojiDatasets = { en: englishEmojiDataset };
