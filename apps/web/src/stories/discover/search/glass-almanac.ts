import { illustratedCover } from '../../../../../../fixtures/storybook/artwork';
import { reviewGenres, type ReviewItem } from '../../../kernel/fixtures/collection-showcase';

// Public, synthetic subjects from the settled book-search pilot. Eric's Work has no chapter count.
export const almanacQuery = 'Glass Almanac';
const scheme = { id: '01a2b470-41a6-7582-ab70-1beb48f100d6', label: 'Almanac themes' };
export const stargazing = { id: '01a2b470-431f-7229-a63b-2ba097a50f53', label: 'Stargazing', scheme };
export const warfare = { id: '01a2b470-4376-7233-a90e-1c6c33b89ee5', label: 'Warfare', scheme };

const book = { type: 'schema:Book', description: '', color: '#20465a' } as const;
export const miraWork = {
  ...book,
  cover: illustratedCover('moon'),
  id: '01a2b470-4473-722f-82b9-4726b6fbcffc',
  labels: { en: 'The Glass Almanac' },
  creator: { id: '01a2b470-43f5-72ab-90ad-e8363685f000', label: 'Mira Vale' },
  genre: reviewGenres[0]!,
  characters: 1400000,
  chapters: 120,
  keywords: [stargazing],
};
export const ericWork = {
  ...book,
  cover: illustratedCover('fireworks'),
  id: '01a2b470-44b6-77f6-9f2e-d19dd269def1',
  labels: { en: 'The Glass Almanac' },
  creator: { id: '01a2b470-4439-76b0-a764-bdf6b5d0f31f', label: 'Eric Lin' },
  genre: reviewGenres[1]!,
  characters: 1100000,
  keywords: [stargazing],
};
export const orchards = {
  ...book,
  cover: illustratedCover('garden'),
  id: '01a2b470-46e7-74e1-bb91-e9aa80e894de',
  labels: { en: 'Glass Almanac of Orchards' },
  characters: 1500000,
  chapters: 130,
};
export const siege = {
  ...book,
  cover: illustratedCover('storm'),
  id: '01a2b470-46b9-71d6-89fd-3c8d22fcfd32',
  labels: { en: 'Glass Almanac of the Siege' },
  characters: 1300000,
  chapters: 110,
  keywords: [stargazing, warfare],
};
export const pocketEdition = {
  ...book,
  cover: illustratedCover('island'),
  id: '01a2b470-4503-702f-a408-0b6d2c2da633',
  type: 'bf:Instance' as const,
  labels: { en: 'The Glass Almanac · Pocket edition' },
  creator: ericWork.creator,
  exampleOfWork: ericWork,
  language: 'fr',
  characters: 1250000,
  chapters: 105,
};

export const almanacCatalogue: ReviewItem[] = [miraWork, ericWork, orchards, siege, pocketEdition];
