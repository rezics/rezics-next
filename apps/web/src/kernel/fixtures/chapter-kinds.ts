import { chapterKindScheme, reviewedVocabularyByScheme } from '@rezics/definitions/reviewed-vocabulary';

/** Stable only inside Storybook. Live IDs come from the disclosed native catalogue. */
export const chapterKinds = reviewedVocabularyByScheme(chapterKindScheme)
  .filter((seed) => seed.type === 'skos:Concept')
  .map(({ literalMember: member, labels }, index) => ({
    id: '01939240-28a1-7c61-870c-00000000200' + (index + 1),
    member,
    labels,
  }));
