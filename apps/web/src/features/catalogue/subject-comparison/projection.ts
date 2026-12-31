import { isPostPlacement } from '@rezics/definitions/about-post';
import type { Release } from '@rezics/definitions/contract';
import { readNativeSpoilerLevel } from '@rezics/filter';
import { LANGUAGE_PROPERTY, languageName, originalLanguage } from '../../../subject/language';
import { quantityPresentation } from '../../../subject/native-quantity';
import { readingDateText, type TimePresentation } from '../../../subject/native-time';
import type { Related, Subject } from '../../../subject/read-contract';
import type { SubjectPageData } from '../../pages/page-model';
import {
  bestRank,
  detailFieldLabel,
  fieldLabel,
  isRecord,
  pageText,
  spoilerLevel,
  SPOILER_PROPERTY,
  type Snak,
} from '../../pages/reading-values';
import { subjectCatalogueTagDefinitions } from '../../pages/subject-catalogue-metadata';
import { subjectBody } from '../../pages/subject-read';
import { candidateContext } from '../candidate-context';
import { encodedBytes } from '../release-fidelity/encoding';
import { roleFirst } from '../role-options';
import { softwareReadingKind } from '../software-releases/model';
import { requirementFields, subjectId } from './address';

type Text = ReturnType<typeof pageText>;
export type ComparisonLabels = {
  contributors: (locale: string) => string;
  creditLabel: (property: string, locale: string) => string | undefined;
  workRole: (property: string, value: string, locale: string) => string | undefined;
  time: (content: unknown, locale: string) => TimePresentation | undefined;
};

type Value = { language?: string; text: string; lang?: string | undefined; target?: string; key: string };
type Version = { revision: number; release: string };
export type Fact = {
  assertion?: Version;
  property: string;
  label: Text;
  statement: string;
  value: Value;
  notes: string[];
};
export type ComparisonRecord = {
  source?: Version;
  id: string;
  title: Text;
  type: Text;
  typeId?: string;
  facts: Fact[];
  fields?: Record<string, Text>;
  edition?: { release: string; chapters: boolean };
  software?: boolean;
};
export type Pair = { left: ComparisonRecord; right: ComparisonRecord };
export type ComparisonAddress = {
  id: string;
  other: string;
  context: string;
  realm?: string | undefined;
  reader: string | null;
  locale: string;
};

/** Keys contain native values, never translated labels, rendered dates or converted measurements. */
function disclosedValue(part: Snak, related: Related, locale: string, labels: ComparisonLabels): Value | undefined {
  if (part.value.type !== 'value') return;
  const { content } = part.value;
  const { id, data_type } = part.property;
  const key = (...values: unknown[]) => JSON.stringify([id, data_type, ...values]);
  switch (data_type) {
    case 'wikibase-item': {
      if (typeof content !== 'string' || !subjectId.test(content) || !Object.hasOwn(related, content)) return;
      const record = related[content];
      if (!record) return;
      const target = record.redirect ?? content;
      const name = pageText(record.labels, locale);
      if (!subjectId.test(target) || !name.text.trim()) return;
      // One person can be credited for different work. Retain the property on every occurrence.
      return { ...name, target, key: target };
    }
    case 'time': {
      const date = labels.time(content, locale);
      if (!isRecord(content) || date?.state !== 'supported') return;
      return {
        text: readingDateText(date, locale),
        key: key(date.date, date.calendar, date.precision, content.timezone, content.before, content.after),
      };
    }
    case 'quantity': {
      const quantity = quantityPresentation(content, related, locale);
      if (!isRecord(content) || !quantity || quantity.unitLabel === null) return;
      return {
        text: [quantity.numbers.replace(/^\+/u, ''), quantity.unitLabel].filter(Boolean).join(' '),
        key: key(content.amount, content.unit, content.lowerBound, content.upperBound),
      };
    }
    case 'monolingualtext':
      if (
        !isPostPlacement(id) &&
        isRecord(content) &&
        typeof content.language === 'string' &&
        typeof content.text === 'string' &&
        content.text.trim()
      )
        return {
          text: content.text,
          lang: content.language,
          language: languageName(content.language, locale) ?? content.language,
          key: key(content.language, content.text),
        };
      return;
    case 'string':
    case 'external-id': {
      if (typeof content !== 'string' || !content.trim()) return;
      if (id === LANGUAGE_PROPERTY) {
        const name = languageName(content, locale);
        return name ? { text: name, key: key(content) } : undefined;
      }
      const display = labels.workRole(id, content, locale);
      return { text: display ?? content, key: key(content) };
    }
  }
}

/** Project only what an ordinary reader may see without revealing spoilers. No hidden row affects grouping. */
export function projectRecord(
  labels: ComparisonLabels,
  subject: Subject,
  related: Related,
  type: Text,
  locale: string,
  definitions?: Release['properties'],
): ComparisonRecord {
  const { creditLabel, contributors } = labels;
  const label = (id: string) => pageText(Object.hasOwn(related, id) ? related[id]?.labels : undefined, locale);
  const facts: Fact[] = [];
  for (const [property, statements] of Object.entries(subject.statements)) {
    // Resolution can describe omitted sibling slots. The evidence reader admits the selected statements themselves.
    if (!statements) continue;
    const name = label(property);
    if (!name.text || name.text === property) continue;
    for (const statement of bestRank(statements)) {
      if (statement.property.id !== property || !subjectId.test(statement.id) || spoilerLevel(statement) > 0) continue;
      const value = disclosedValue(statement, related, locale, labels);
      if (!value) continue;
      const notes = roleFirst(statement.qualifiers).flatMap((part) => {
        if (part.property.id === SPOILER_PROPERTY) return [];
        const note = disclosedValue(part, related, locale, labels);
        // A listing may disclose the market and language labels only through its pinned definitions.
        const id = part.property.id;
        const qualifier = definitions?.[property]?.qualifiers?.includes(id) ? definitions[id] : undefined;
        const name = qualifier ? pageText(qualifier.labels, locale) : label(id);
        const field = creditLabel(id, locale) ?? fieldLabel(name, locale).text;
        return field && note ? [field + ' · ' + note.text] : [];
      });
      facts.push({
        property,
        label: detailFieldLabel(property, name, locale, contributors),
        statement: statement.id,
        value,
        notes,
      });
    }
  }
  return {
    id: subject.id,
    title: pageText(subject.labels, locale, originalLanguage(subject)),
    type: fieldLabel(type, locale),
    facts,
  };
}

function exactVersion({ revision, release }: Version) {
  return (
    Number.isSafeInteger(revision) && revision > 0 && revision <= 2147483647 && /^sha256:[a-f0-9]{64}$/.test(release)
  );
}

/** Attach only the exact Global statements already admitted to the comparison, in one pass. */
export function pinComparison(record: ComparisonRecord, subject: Subject) {
  if (subject.context !== candidateContext || record.id !== subject.id || !exactVersion(subject)) return;
  record.source = { revision: subject.revision, release: subject.release };
  const facts = new Map(record.facts.map((fact) => [fact.statement, fact]));
  const seen = new Set<string>();
  for (const [property, rows] of Object.entries(subject.statements)) {
    for (const row of rows ?? []) {
      const fact = facts.get(row.id);
      if (!fact) continue;
      if (seen.has(row.id)) {
        delete fact.assertion;
        continue;
      }
      seen.add(row.id);
      if (
        !row.rezics ||
        !exactVersion(row.rezics) ||
        property !== fact.property ||
        row.property.id !== property ||
        row.qualifiers.some(
          (part) =>
            part.property.id === SPOILER_PROPERTY &&
            (part.value.type !== 'value' || readNativeSpoilerLevel(part.value.content) !== '0'),
        )
      )
        continue;
      fact.assertion = { revision: row.rezics.revision, release: row.rezics.release };
    }
  }
}

/** Bind both clients to the requested overview before projecting any value or catalogue definition. */
export function comparisonOverview(
  page: SubjectPageData,
  expected: string,
  { context, locale, realm }: Pick<ComparisonAddress, 'context' | 'locale' | 'realm'>,
  labels: ComparisonLabels,
  canCite?: (page: SubjectPageData, read: NonNullable<ReturnType<typeof subjectBody>>) => boolean,
) {
  if (page.account || page.subject !== expected) return;
  const body = subjectBody(page);
  if (
    !body ||
    body.account ||
    body.subject.id !== expected ||
    body.subject.context !== context ||
    (page.context && page.context.id !== context) ||
    (page.context?.population.kind === 'realm' ? page.context.population.id : undefined) !== realm
  )
    return;
  const release = subjectCatalogueTagDefinitions(body.subject, page.catalogue);
  const type = pageText(release?.types[body.subject.type]?.labels, locale);
  const kind = body.subject.type;
  const software = release && softwareReadingKind(release, kind);
  const eligible = !realm && !!release && (!!software || kind === 'bf:Instance');
  const record = projectRecord(
    labels,
    body.subject,
    body.related,
    type,
    locale,
    eligible ? release.properties : undefined,
  );
  if (!realm && context === candidateContext) record.typeId = kind;
  // Field names come from the pinned schema even when neither reading discloses a value.
  if (eligible) {
    if (kind === 'bf:Instance') {
      record.edition = {
        release: body.subject.release,
        chapters: !!page.catalogue?.directions?.some(
          (direction) =>
            direction.property === 'rezics:chapter' &&
            direction.direction === 'forward' &&
            direction.state === 'admitted' &&
            direction.release === body.subject.release,
        ),
      };
    }
    if (software) record.software = true;
    const fields: NonNullable<ComparisonRecord['fields']> = {};
    const properties = new Set(release.types[kind]?.properties);
    for (const [code, property] of Object.entries(requirementFields)) {
      if (!properties.has(property)) continue;
      const label = fieldLabel(pageText(release.properties[property]?.labels, locale), locale);
      if (label.text) fields[code] = label;
    }
    if (Object.keys(fields).length) record.fields = fields;
  }
  if (record.facts.length > 512 || encodedBytes(record) > 512 * 1024) return;
  if (!realm && canCite?.(page, body)) pinComparison(record, body.subject);
  return { record, source: { id: expected, revision: body.subject.revision }, release: body.subject.release };
}
