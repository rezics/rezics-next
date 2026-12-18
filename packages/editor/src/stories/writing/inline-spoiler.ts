import { fromMarkdown } from '@rezics/document';

export const hiddenPhrase = 'the distress signal is coming from her own ship, which vanished twelve years earlier';
export const spoilerDraft = fromMarkdown(
  `In the last chapter, Mara finally learns that >!${hiddenPhrase}!<. She lights the beacon again.`,
);
