import { m } from '../paraglide/messages.js';
import type { SubjectSummary } from '../media/summary';
import { languageName, LANGUAGE_PROPERTY } from './language';
import { quantityPresentation } from './quantity-presentation';
import { timePresentation } from './time-presentation';
import type { Related } from './read-contract';

type Qualifier = {
  property: { id: string; data_type: string };
  value: { type: string; content?: unknown };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

type QuantityContent = { amount: string; unit: string; lowerBound?: string; upperBound?: string };
type QualifiedQuantity = {
  content: QuantityContent;
  presentation: NonNullable<ReturnType<typeof quantityPresentation>>;
};

export type QualifiedNote = {
  text: string;
  /** A disclosed, readable value for grouping or comparing labels. Unresolved targets have none. */
  value?: string;
  property?: string;
  subject?: { id: string; label: string; summary?: SubjectSummary };
  language?: string;
  quantity?: QualifiedQuantity;
};

function disclosedSummary(related: Record<string, unknown>, target: string): Record<string, unknown> | undefined {
  if (!target.trim() || !Object.hasOwn(related, target)) return undefined;
  const summary = related[target];
  return isRecord(summary) && Object.hasOwn(summary, 'id') && summary.id === target ? summary : undefined;
}

function summaryLabel(summary: Record<string, unknown> | undefined): { value: string; language?: string } | undefined {
  if (!summary || !Object.hasOwn(summary, 'label')) return undefined;
  const label = summary.label;
  if (typeof label === 'string' && label.trim()) return { value: label };
  if (
    isRecord(label) &&
    Object.hasOwn(label, 'value') &&
    Object.hasOwn(label, 'language') &&
    Object.keys(label).length === 2 &&
    typeof label.value === 'string' &&
    label.value.trim() &&
    typeof label.language === 'string'
  )
    return { value: label.value, language: label.language };
  return undefined;
}

/** Order and names repeated verbatim stay in the statement for inspection. */
export function visibleCreditQualifier(
  property: string | undefined,
  value: string | undefined,
  creditedSubject?: string,
  roleHeading?: string,
) {
  if (property === 'schema:position' || property === 'wdt:P1545') return false;
  if (!value) return true;
  const text = value.normalize().trim();
  if (property === 'wdt:P1932') return text !== creditedSubject?.normalize().trim();
  if (property === 'wdt:P3831' && roleHeading)
    return text.toLowerCase() !== roleHeading.normalize().trim().toLowerCase();
  return true;
}

/** Shared reading labels for a full Subject statement and its relationship projection. */
export function creditQualifierLabels(locale: string): Readonly<Record<string, string>> {
  const options = { locale: locale as never };
  return {
    'wdt:P1932': m.subject_credit_named({}, options),
    'wdt:P1545': m.subject_credit_order({}, options),
    'schema:position': m.subject_credit_order({}, options),
    'wdt:P3831': m.subject_credit_role({}, options),
    'wdt:P453': m.subject_credit_character({}, options),
    'schema:character': m.subject_credit_character({}, options),
    'wdt:P518': m.subject_credit_part({}, options),
    [LANGUAGE_PROPERTY]: m.subject_credit_language({}, options),
    'schema:affiliation': m.subject_credit_team({}, options),
    'schema:startDate': m.subject_credit_start({}, options),
    'schema:endDate': m.subject_credit_end({}, options),
  };
}

/** Preserve one statement's qualifiers. Item labels come only from this response's disclosed related projection. */
export function qualifiedNotes(
  statement: { qualifiers: readonly Qualifier[] },
  related: unknown,
  locale: string,
): QualifiedNote[] {
  const options = { locale: locale as never };
  const labels = creditQualifierLabels(locale);
  const disclosed = isRecord(related) ? related : {};
  return statement.qualifiers.flatMap((snak): QualifiedNote[] => {
    if (!Object.hasOwn(labels, snak.property.id)) return [];
    const prefix = labels[snak.property.id]!;
    const property = snak.property.id;
    if (snak.value.type === 'somevalue' || snak.value.type === 'novalue')
      return [
        {
          property,
          text: `${prefix}: ${
            snak.value.type === 'somevalue' ? m.subject_value_unknown({}, options) : m.subject_value_none({}, options)
          }`,
        },
      ];
    if (snak.value.type !== 'value') return [];
    const content = snak.value.content;
    if (snak.property.data_type === 'wikibase-item' && typeof content === 'string') {
      const summary = disclosedSummary(disclosed, content);
      const label = summaryLabel(summary)?.value;
      const type = typeof summary?.type === 'string' ? summary.type : undefined;
      // A missing human label does not disclose the target or erase the qualifier's category.
      return [
        {
          property,
          text: `${prefix}: ${label ?? m.subject_value_unlabelled({}, options)}`,
          ...(label
            ? {
                value: label,
                subject: {
                  id: content,
                  label,
                  ...(summary && type ? { summary: summary as unknown as SubjectSummary } : {}),
                },
              }
            : {}),
        },
      ];
    }
    if (
      (snak.property.data_type === 'string' || snak.property.data_type === 'external-id') &&
      typeof content === 'string'
    ) {
      const value = property === LANGUAGE_PROPERTY ? (languageName(content, locale) ?? content) : content;
      return value.trim() ? [{ property, text: `${prefix}: ${value}`, value }] : [];
    }
    if (
      snak.property.data_type === 'monolingualtext' &&
      isRecord(content) &&
      typeof content.text === 'string' &&
      content.text.trim() &&
      typeof content.language === 'string'
    )
      return [{ property, text: `${prefix}: ${content.text}`, value: content.text, language: content.language }];
    if (snak.property.data_type === 'time') {
      const date = timePresentation(content, locale);
      const value = date.state === 'supported' ? (date.structuredDate ?? date.text) : date.text;
      return [{ property, text: `${prefix}: ${value}`, value }];
    }
    if (snak.property.data_type === 'quantity') {
      // Relation reads disclose summaries, while the shared presenter reads localized label maps.
      const units: Related = {};
      if (isRecord(content) && typeof content.unit === 'string') {
        const label = summaryLabel(disclosedSummary(disclosed, content.unit));
        if (label?.language !== undefined) units[content.unit] = { labels: { [label.language]: label.value } };
      }
      const presentation = quantityPresentation(content, units, locale);
      return presentation && isRecord(content)
        ? [{ property, text: `${prefix}:`, quantity: { content: content as QuantityContent, presentation } }]
        : [{ property, text: `${prefix}: ${m.subject_value_unknown({}, options)}` }];
    }
    return [];
  });
}
