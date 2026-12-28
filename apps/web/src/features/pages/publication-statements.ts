import { pageDocumentReferences, pickLanguage } from '@rezics/composition';
import type { Release } from '@rezics/definitions/contract';
import { originalLanguage } from '../../subject/language';
import type { Subject } from '../../subject/read-contract';
import { defaultReader, type Reader } from '../../subject/reader-settings';
import { bestRank, isRecord, spoilerLevel, type Stmt } from './reading-values';

export type PublicationDefinitions = Pick<Release, 'types' | 'properties'>;

function isStmt(value: unknown): value is Stmt {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.rank === 'string' &&
    isRecord(value.property) &&
    typeof value.property.id === 'string' &&
    typeof value.property.data_type === 'string' &&
    isRecord(value.value) &&
    typeof value.value.type === 'string' &&
    Array.isArray(value.qualifiers) &&
    Array.isArray(value.references)
  );
}

/** Rank and spoiler selection used by both the rendered overlay and JSON-LD. */
export function publicPublicationStatements(
  subject: Subject,
  property: string,
  reader: Reader = defaultReader,
  locale?: string,
): Stmt[] {
  const statements = (subject.statements[property] ?? []).filter(isStmt);
  const eligible = statements.filter(
    (statement) => (statement.rank === 'normal' || statement.rank === 'preferred') && spoilerLevel(statement) === 0,
  );
  if (!eligible.length) return [];
  const visible = bestRank(eligible).filter((statement) => spoilerLevel(statement) <= reader.spoilerLevel);
  if (!visible.some((statement) => statement.property.data_type === 'document')) return visible;
  const candidate = pageDocumentReferences(subject, [property], locale ?? 'en')[0]?.candidate;
  const selected = candidate ? visible.filter((statement) => statement.id === candidate) : [];
  const original = originalLanguage(subject);
  const languages = selected.flatMap((statement) => {
    const content = statement.value.type === 'value' ? statement.value.content : undefined;
    return statement.property.data_type === 'document' && isRecord(content) && typeof content.language === 'string'
      ? [content.language]
      : [];
  });
  const language = languages.length > 1 ? pickLanguage(languages, locale ?? 'en', original) : undefined;
  return selected.filter((statement) => {
    const content = statement.value.content;
    return language === undefined || !isRecord(content) || content.language === language;
  });
}
