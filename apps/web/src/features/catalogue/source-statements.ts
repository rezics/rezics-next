import { pageDocumentReferences, pickLanguage } from '@rezics/composition';
import type { Subject } from '../../subject/read-contract';
import { defaultReader } from '../../subject/reader-settings';
import { bestRank, isRecord, spoilerLevel, type Stmt } from '../pages/reading-values';
import { encyclopediaProperty } from './encyclopedia-sections';

/** Select the current statements for a field in native order, before projecting values or citations. */
export function publicSourceStatements(
  subject: Subject,
  property: string,
  statements: Stmt[],
  locale: string,
  original: string | undefined,
  exactMatch = false,
) {
  let selected: (Stmt & { rezics?: { release: string; revision: number } })[];
  if (encyclopediaProperty(property)) {
    // Match Details even for tied translations or a gated higher rank.
    const candidate = pageDocumentReferences(subject, [property], locale)[0]?.candidate;
    if (!candidate) return [];
    selected = statements.filter((row) => row.id === candidate);
  } else {
    selected = bestRank(statements).filter((statement) => spoilerLevel(statement) <= defaultReader.spoilerLevel);
    const languages = selected.flatMap(({ property, value }) =>
      property.data_type === 'document' &&
      value.type === 'value' &&
      isRecord(value.content) &&
      typeof value.content.language === 'string'
        ? [value.content.language]
        : [],
    );
    const language = exactMatch ? undefined : pickLanguage(languages, locale, original);
    selected = selected.filter(
      ({ property, value }) =>
        exactMatch ||
        property.data_type !== 'document' ||
        !isRecord(value.content) ||
        value.content.language === language,
    );
  }
  return selected;
}
