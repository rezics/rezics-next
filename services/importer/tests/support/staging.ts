import { createSourceRegistration } from '../../src/providers/source-registry.ts';

export function conversionObserver(convert: (ordinal: number) => void) {
  let count = 0;
  return {
    observer: {
      onStagingConversion() {
        convert(++count);
      },
    },
    conversions: () => count,
  };
}

export function observedSource(kind: 'bangumi' | 'wikidata' | 'openlibrary', convert: (ordinal: number) => void) {
  return { registration: createSourceRegistration(kind), ...conversionObserver(convert) };
}
