import { gameGenreScheme, reviewedVocabularyConcept } from '@rezics/definitions/reviewed-vocabulary';
import { storyVisualNovelGenreId } from '../story-subjects';

/** Synthetic Subject ID for Storybook. The reviewed vocabulary supplies the labels across locales. */
export const visualNovelGenre = {
  id: storyVisualNovelGenreId,
  member: 'visual-novel',
  labels: reviewedVocabularyConcept(gameGenreScheme, 'visual-novel')!.labels,
} as const;
