import { pickLanguage } from '@rezics/composition';
import type { ReleasedRelationDirectionResult } from '@rezics/definitions';
import { LANGUAGE_PROPERTY, originalLanguage } from '../../../subject/language';
import type { Reader } from '../../../subject/reader';
import type { Related, Subject } from '../../../subject/read-contract';
import { timePresentation } from '../../../subject/time-presentation';
import { isRecord, pageText, type Snak } from '../../pages/shared';
import { literaryGrain, literarySelected, type LiteraryDefinitions } from './model';

export type EditionCitationInput = {
  subject: Subject;
  related: Related;
  definitions: LiteraryDefinitions;
  directions: readonly ReleasedRelationDirectionResult[] | undefined;
  digest: string;
  reader: Reader;
  locale: string;
};

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

function valueOf(snak: Snak): unknown {
  return snak.value.type === 'value' ? snak.value.content : undefined;
}

function pageCount(value: unknown): string | undefined {
  if (!isRecord(value) || value.unit !== '1' || typeof value.amount !== 'string') return;
  if (value.lowerBound !== undefined || value.upperBound !== undefined) return;
  // Keep the integer exact even if the catalogue value exceeds the JavaScript safe integer range.
  return /^\+?[1-9]\d*$/.test(value.amount) ? value.amount.replace(/^\+/, '') : undefined;
}

function publicationDate(value: unknown, locale: string) {
  const date = timePresentation(value, locale);
  if (date.state !== 'supported' || !date.structuredDate) return;
  const parts = date.structuredDate.split('-').map(Number);
  if (parts.every(Number.isSafeInteger)) return { 'date-parts': [parts] };
}

/** Project the selected Subject's disclosed bibliography in native contributor order. */
export function editionCitation({
  subject,
  related,
  definitions,
  directions,
  digest,
  reader,
  locale,
}: EditionCitationInput) {
  const grain = literaryGrain(subject.type, definitions);
  if (grain !== 'work' && grain !== 'edition') return;

  const properties = definitions.types[subject.type]?.properties ?? [];
  const statements = (property: string, datatype: string) => {
    const definition = definitions.properties[property];
    if (!properties.includes(property) || definition?.datatype !== datatype) return [];
    if (
      definition.relation &&
      !directions?.some(
        (direction) =>
          direction.property === property &&
          direction.direction === 'forward' &&
          direction.state === 'admitted' &&
          direction.release === digest,
      )
    )
      return [];
    return literarySelected(subject, property, reader).filter(
      (statement) => statement.property.id === property && statement.property.data_type === datatype,
    );
  };
  const values = (property: string, datatype: string) => statements(property, datatype).map(valueOf);
  const creditNames = (property: string) =>
    statements(property, 'wikibase-item').flatMap((statement) => {
      const target = valueOf(statement);
      if (typeof target !== 'string' || !Object.hasOwn(related, target)) return [];
      const summary = related[target];
      if (!summary) return [];
      const creditedAs = statement.qualifiers.find((snak) => snak.property.id === 'wdt:P1932');
      const name = (creditedAs && text(valueOf(creditedAs))) ?? text(pageText(summary.labels, locale).text);
      return name ? [name] : [];
    });
  const names = (property: string) => {
    const credits = creditNames(property);
    // The catalogue supplies display names, with no reliable given/family split.
    return credits.length ? credits.map((literal) => ({ literal })) : undefined;
  };

  const first = <T>(items: readonly unknown[], read: (value: unknown) => T | undefined): T | undefined => {
    for (const item of items) {
      const value = read(item);
      if (value !== undefined) return value;
    }
  };
  const languages = values(LANGUAGE_PROPERTY, 'string').map(text).filter((value) => value !== undefined);
  const publishers = creditNames('schema:publisher');

  return {
    id: subject.id,
    type: 'book' as const,
    title: text(pageText(subject.labels, locale, originalLanguage(subject)).text),
    author: names('schema:author'),
    translator: names('schema:translator'),
    illustrator: names('schema:illustrator'),
    editor: names('schema:editor'),
    contributor: names('schema:contributor'),
    publisher: publishers.join('; ') || undefined,
    issued: first(values('schema:datePublished', 'time'), (value) => publicationDate(value, locale)),
    language: pickLanguage(languages, locale),
    ISBN: grain === 'edition' ? first(values('schema:isbn', 'external-id'), text) : undefined,
    'number-of-pages': grain === 'edition' ? first(values('schema:numberOfPages', 'quantity'), pageCount) : undefined,
    source: 'REZICS',
    custom: {
      rezics: {
        context: subject.context,
        revision: subject.revision,
        release: subject.release,
        catalogueRelease: digest,
      },
    },
  };
}
