import { pickLanguage } from '@rezics/composition';
import type { ReleasedRelationDirectionResult } from '@rezics/definitions';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import settings from '../../../../project.inlang/settings.json' with { type: 'json' };
import { LANGUAGE_PROPERTY, languageName, originalLanguage } from '../../../subject/language';
import type { Reader } from '../../../subject/reader-settings';
import type { Related, Subject } from '../../../subject/read-contract';
import { nativeTime } from '../../../subject/native-time';
import { isRecord, pageText, type Snak, type Stmt } from '../../pages/reading-values';
import { literaryGrain, literarySelected, type LiteraryDefinitions } from './selection';
import { editionTranslatorProperty } from './presentation';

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
  return snak.value?.type === 'value' ? snak.value.content : undefined;
}

function recordedEditionLanguages(statements: readonly Stmt[]) {
  return statements.flatMap((statement) => {
    const tag = text(valueOf(statement));
    const canonical = canonicalLanguageKey(tag);
    if (!tag || !canonical) return [];
    return [{ tag, canonical, statement: statement.id, rank: statement.rank }];
  });
}

function primaryEditionLanguage(languages: ReturnType<typeof recordedEditionLanguages>): string | undefined {
  const preferred = languages.filter(({ rank }) => rank === 'preferred');
  const strongest = new Set((preferred.length ? preferred : languages).map(({ canonical }) => canonical));
  if (strongest.size === 1) return strongest.values().next().value;
}

/** CSL 1.0.2 uses an ISO 639-1 code with an optional two-letter region. */
function cslEditionLanguage(tag: string | undefined): string | undefined {
  if (!tag) return;
  const { language, region } = new Intl.Locale(tag);
  if (!/^[a-z]{2}$/u.test(language) || !languageName(language, settings.baseLocale)) return;
  return region && /^[A-Z]{2}$/u.test(region) ? `${language}-${region}` : language;
}

function pageCount(value: unknown): string | undefined {
  if (!isRecord(value) || value.unit !== '1' || typeof value.amount !== 'string') return;
  if (value.lowerBound !== undefined || value.upperBound !== undefined) return;
  // Keep the integer exact even if the catalogue value exceeds the JavaScript safe integer range.
  return /^\+?[1-9]\d*$/.test(value.amount) ? value.amount.replace(/^\+/, '') : undefined;
}

function publicationDate(value: unknown) {
  const date = nativeTime(value);
  if (date.state !== 'supported' || !date.structuredDate) return;
  const parts = date.structuredDate.split('-').map(Number);
  if (parts.every(Number.isSafeInteger)) return { 'date-parts': [parts] };
}

// The entry action and the bibliography must admit exactly the same directional facts.
export function citationFields({ subject, related, definitions, directions, digest, reader }: EditionCitationInput) {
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
  const creditNames = (property: string, itemLocale: string) =>
    statements(property, 'wikibase-item').flatMap((statement) => {
      const target = valueOf(statement);
      if (typeof target !== 'string' || !Object.hasOwn(related, target)) return [];
      const summary = related[target];
      if (!summary) return [];
      const creditedAs = statement.qualifiers.find((snak) => snak.property.id === 'wdt:P1932');
      const name = (creditedAs && text(valueOf(creditedAs))) ?? text(pageText(summary.labels, itemLocale).text);
      return name ? [name] : [];
    });
  const first = <T>(items: readonly unknown[], read: (value: unknown) => T | undefined): T | undefined => {
    for (const item of items) {
      const value = read(item);
      if (value !== undefined) return value;
    }
  };
  return {
    statements,
    creditNames,
    values,
    first,
    published: () => first(values('schema:datePublished', 'time'), publicationDate),
  };
}

export function editionCitation(input: EditionCitationInput) {
  const { subject, definitions, digest, locale } = input;
  const grain = literaryGrain(subject.type, definitions);
  if (grain !== 'work' && grain !== 'edition') return;
  const { statements, creditNames, values, first, published } = citationFields(input);
  const languageStatements = statements(LANGUAGE_PROPERTY, 'string');
  const editionLanguages = grain === 'edition' ? recordedEditionLanguages(languageStatements) : [];
  const primaryLanguage = primaryEditionLanguage(editionLanguages);
  const original = grain === 'work' ? originalLanguage(subject) : undefined;
  const itemLocale = grain === 'edition' ? (primaryLanguage ?? settings.baseLocale) : locale;
  const names = (property: string) => {
    const credits = creditNames(property, itemLocale);
    // The catalogue supplies display names, with no reliable given/family split.
    return credits.length ? credits.map((literal) => ({ literal })) : undefined;
  };

  const publishers = creditNames('schema:publisher', itemLocale);
  const language =
    grain === 'edition'
      ? cslEditionLanguage(primaryLanguage)
      : pickLanguage(
          languageStatements.map((statement) => text(valueOf(statement))).filter((tag) => tag !== undefined),
          locale,
        );

  return {
    id: subject.id,
    type: 'book' as const,
    title: text(pageText(subject.labels, itemLocale, original).text),
    author: names('schema:author'),
    translator: names(editionTranslatorProperty),
    illustrator: names('schema:illustrator'),
    editor: names('schema:editor'),
    contributor: names('schema:contributor'),
    publisher: publishers.join('; ') || undefined,
    issued: published(),
    language,
    ISBN: grain === 'edition' ? first(values('schema:isbn', 'external-id'), text) : undefined,
    'number-of-pages': grain === 'edition' ? first(values('schema:numberOfPages', 'quantity'), pageCount) : undefined,
    source: 'REZICS',
    custom: {
      rezics: {
        context: subject.context,
        revision: subject.revision,
        release: subject.release,
        catalogueRelease: digest,
        ...(editionLanguages.length
          ? { languageEvidence: editionLanguages.map(({ tag, statement, rank }) => ({ tag, statement, rank })) }
          : {}),
      },
    },
  };
}
