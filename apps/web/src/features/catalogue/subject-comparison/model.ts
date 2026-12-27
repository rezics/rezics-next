import { alignByKey } from '@rezics/composition/analysis';
import type { Release } from '@rezics/definitions/contract';
import { isPostPlacement } from '@rezics/definitions/about-post';
import { LANGUAGE_PROPERTY, languageName, originalLanguage } from '../../../subject/language';
import { quantityPresentation } from '../../../subject/quantity-presentation';
import { readingDateText, timePresentation } from '../../../subject/time-presentation';
import type { Related, Subject } from '../../../subject/read-contract';
import { bestRank, fieldLabel, isRecord, pageText, spoilerLevel, type Snak } from '../../pages/shared';
import { detailFieldLabel } from '../../pages/subject-encyclopedia';
import { SPOILER_PROPERTY } from '../../pages/values';
import { creditLabel, roleFirst } from '../credit-fields';
import { workRoles } from '../work-roles';
import { subjectId } from './address';
export { subjectId } from './address';

type Text = ReturnType<typeof pageText>;
type Value = { language?: string; text: string; lang?: string | undefined; target?: string; key: string };
export type Fact = {
  property: string;
  label: Text;
  statement: string;
  value: Value;
  notes: string[];
};
export type ComparisonRecord = {
  id: string;
  title: Text;
  type: Text;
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
function disclosedValue(part: Snak, related: Related, locale: string): Value | undefined {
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
      const date = timePresentation(content, locale);
      if (!isRecord(content) || date.state !== 'supported') return;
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
      const display = workRoles(id, locale)?.find((role) => role.value === content)?.label;
      return { text: display ?? content, key: key(content) };
    }
  }
}

/** Project only what an ordinary reader may see without revealing spoilers. No hidden row affects grouping. */
export function comparisonRecord(
  subject: Subject,
  related: Related,
  type: Text,
  locale: string,
  definitions?: Release['properties'],
): ComparisonRecord {
  const label = (id: string) => pageText(Object.hasOwn(related, id) ? related[id]?.labels : undefined, locale);
  const facts: Fact[] = [];
  for (const [property, statements] of Object.entries(subject.statements)) {
    // Resolution can describe omitted sibling slots. The evidence reader admits the selected statements themselves.
    if (!statements) continue;
    const name = label(property);
    if (!name.text || name.text === property) continue;
    for (const statement of bestRank(statements)) {
      if (statement.property.id !== property || !subjectId.test(statement.id) || spoilerLevel(statement) > 0) continue;
      const value = disclosedValue(statement, related, locale);
      if (!value) continue;
      const notes = roleFirst(statement.qualifiers).flatMap((part) => {
        if (part.property.id === SPOILER_PROPERTY) return [];
        const note = disclosedValue(part, related, locale);
        // A listing may disclose the market and language labels only through its pinned definitions.
        const id = part.property.id;
        const qualifier = definitions?.[property]?.qualifiers?.includes(id) ? definitions[id] : undefined;
        const name = qualifier ? pageText(qualifier.labels, locale) : label(id);
        const field = creditLabel(id, locale) ?? fieldLabel(name, locale).text;
        return field && note ? [field + ' · ' + note.text] : [];
      });
      facts.push({ property, label: detailFieldLabel(property, name, locale), statement: statement.id, value, notes });
    }
  }
  return {
    id: subject.id,
    title: pageText(subject.labels, locale, originalLanguage(subject)),
    type: fieldLabel(type, locale),
    facts,
  };
}

/** Compare values first. Only the remainder can count as different or displayed on just one side. */
export function compareRecords({ left, right }: Pair) {
  const values = alignByKey(left.facts, right.facts, (fact) => fact.value.key);
  const shared = values.filter((row) => row.left.length && row.right.length);
  const matched = new Set(shared.map((row) => row.key));
  const unmatched = (fact: Fact) => !matched.has(fact.value.key);
  const fields = alignByKey(left.facts.filter(unmatched), right.facts.filter(unmatched), (fact) => fact.property);
  return {
    shared,
    different: fields.filter((row) => row.left.length && row.right.length),
    single: fields.filter((row) => !row.left.length || !row.right.length),
  };
}
