import type { ConceptMeaningReader } from './index';

export const readMeaning: ConceptMeaningReader = async (data) => {
  const { readConceptMeaning } = await import('./actions');
  return readConceptMeaning({ data });
};
