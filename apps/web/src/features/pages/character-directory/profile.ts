import type { SubjectRead } from '@rezics/client';
import { pageDocumentReferences, pickText } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { originalTitle } from '../../../subject/language';
import { quantityPresentation, quantityText } from '../../../subject/quantity-presentation';
import { timePresentation } from '../../../subject/time-presentation';
import { documentExcerpt } from '../document-excerpt';
import { statementDocument } from '../documents';
import { bestRank, fieldLabel, isRecord, pageText, type Stmt } from '../reading-values';
import type { CharacterFactValue } from './view';

type ProfileFactValue = CharacterFactValue & { level: number; target?: string };
type ProfileFacts = { property: string; label: string; values: ProfileFactValue[] };
export type CharacterProfileExcerpt = {
  original?: string;
  originalLanguage?: string;
  summary?: { text: string; lang?: string };
  facts: ProfileFacts[];
  description?: { text: string; lang?: string; level: number };
};

export function spoilerLevel(statement: Stmt): number {
  let level = 0;
  for (const qualifier of statement.qualifiers) {
    if (!qualifier?.property || !qualifier.value) return Number.POSITIVE_INFINITY;
    if (qualifier.property.id !== 'rezics:spoilerLevel') continue;
    const value = qualifier.value.type === 'value' ? qualifier.value.content : null;
    if (
      qualifier.property.data_type !== 'quantity' ||
      !isRecord(value) ||
      value.unit !== '1' ||
      typeof value.amount !== 'string' ||
      !/^\+?[012]$/.test(value.amount)
    )
      return Number.POSITIVE_INFINITY;
    level = Math.max(level, Number(value.amount));
  }
  return level;
}

/** Only a label disclosed by this response can supply a linked value. */
export function relatedTarget(related: SubjectRead['related'], id: string) {
  const target = Object.hasOwn(related, id) ? related[id] : undefined;
  if (
    !target ||
    ('id' in target && target.id !== id) ||
    ('redirect' in target && target.redirect != null && target.redirect !== id)
  )
    return;
  return target;
}

export function ageText(content: unknown, locale: string) {
  if (!isRecord(content) || content.unit !== 'http://www.wikidata.org/entity/Q577') return;
  const quantity = quantityPresentation(content, {}, locale);
  if (!quantity || !/^\+\d+$/u.test(quantity.numbers)) return;
  const years = quantity.numbers.slice(1);
  if (locale === 'zh-Hans') return years + ' 岁';
  if (locale === 'zh-Hant') return years + ' 歲';
  if (locale === 'ja') return years + '歳';
  if (locale === 'ko') return years + '세';
  return new Intl.NumberFormat(locale, { style: 'unit', unit: 'year', unitDisplay: 'long', useGrouping: false }).format(
    BigInt(years),
  );
}

function characterFact(part: Stmt, read: SubjectRead, locale: string): ProfileFactValue | undefined {
  if (part.value.type !== 'value') return;
  const level = spoilerLevel(part);
  if (level > 2) return;
  const content = part.value.content;
  const { id, data_type } = part.property;
  if (id === 'rezics:characterBirthday') {
    if (data_type !== 'string' || typeof content !== 'string' || !/^--[0-9]{2}-[0-9]{2}$/u.test(content)) return;
    // A leap year supplies a format-only calendar anchor for February 29.
    const monthDay = content.slice(2);
    const date = new Date('2000-' + monthDay + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(5, 10) !== monthDay) return;
    return {
      text: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date),
      level,
    };
  }
  if (id === 'schema:alternateName') {
    if (data_type === 'monolingualtext' && isRecord(content) && typeof content.text === 'string' && content.text.trim())
      return { text: content.text, level, ...(typeof content.language === 'string' ? { lang: content.language } : {}) };
    return;
  }
  if (id === 'schema:birthDate') {
    if (data_type !== 'time') return;
    const date = timePresentation(part.value, locale);
    if (date.state === 'supported') return { text: date.text, level };
    return;
  }
  if (id === 'rezics:characterAge' || id === 'schema:height' || id === 'schema:weight') {
    if (data_type !== 'quantity') return;
    const text =
      id === 'rezics:characterAge' ? ageText(content, locale) : quantityText(id, content, read.related, locale, true);
    if (text) return { text, level };
    return;
  }
  if (data_type !== 'wikibase-item' || typeof content !== 'string') return;
  const label = pageText(relatedTarget(read.related, content)?.labels, locale);
  if (label.text.trim())
    return { text: label.text, level, ...(label.lang ? { lang: label.lang } : {}), target: content };
}

function otherNames(subject: SubjectRead['subject'], locale: string, displayed: string, original?: string) {
  const names: ProfileFactValue[] = [];
  const seen = new Set([displayed, original]);
  function add(text: string, lang: string) {
    if (!text.trim() || seen.has(text) || names.length >= 24) return;
    names.push({ text, lang, level: 0 });
    seen.add(text);
  }
  const aliases = subject.aliases ?? {};
  // Keep the reader’s script when both variants are present. The full profile owns every translation.
  const sibling = locale === 'zh-Hant' ? 'zh-Hans' : locale === 'zh-Hans' ? 'zh-Hant' : undefined;
  const local = Object.hasOwn(aliases, locale) ? aliases[locale] : undefined;
  for (const name of local ?? []) add(name, locale);
  for (const [lang, title] of Object.entries(subject.labels)) {
    if (lang !== sibling || !subject.labels[locale]) add(title, lang);
  }
  for (const [lang, terms] of Object.entries(aliases)) {
    if (lang !== sibling || !local?.length) for (const name of terms) add(name, lang);
  }
  return names;
}

/** Project only admitted profile facts and a statement-bound document excerpt at their own spoiler levels. */
export function characterProfileExcerpt(read: SubjectRead, locale: string): CharacterProfileExcerpt {
  const subject = read.subject;
  const options = { locale: locale as never };
  const displayed = pickText(subject.labels, locale).text;
  const original = originalTitle(subject) ?? (subject.labels.ja ? { text: subject.labels.ja, lang: 'ja' } : undefined);
  const summary = pageText(subject.descriptions, locale);
  const label = (property: string, fallback: string) => {
    const local = pageText(relatedTarget(read.related, property)?.labels, locale);
    return !local.lang && local.text ? fieldLabel(local, locale).text : fallback;
  };
  const labels = {
    'schema:gender': m.subject_character_gender({}, options),
    'rezics:characterAge': m.subject_character_stated_age({}, options),
    'schema:birthDate': label('schema:birthDate', m.subject_character_birth_date({}, options)),
    'rezics:characterBirthday': m.subject_character_birthday({}, options),
    'schema:height': m.subject_character_height({}, options),
    'schema:weight': m.subject_character_weight({}, options),
    'wdt:P1853': m.subject_character_blood_type({}, options),
    'schema:keywords': m.subject_character_traits({}, options),
    'schema:alternateName': m.subject_character_aliases({}, options),
    'wdt:P22': label('wdt:P22', m.subject_character_father({}, options)),
    'wdt:P25': label('wdt:P25', m.subject_character_mother({}, options)),
    'wdt:P3373': label('wdt:P3373', m.subject_character_siblings({}, options)),
    'wdt:P26': label('wdt:P26', m.subject_character_spouse({}, options)),
    'wdt:P451': label('wdt:P451', m.subject_character_partner({}, options)),
    'rezics:characterRival': label('rezics:characterRival', m.subject_character_rival({}, options)),
    'rezics:relatedCharacterIdentity': label(
      'rezics:relatedCharacterIdentity',
      m.subject_character_related_identity({}, options),
    ),
  };
  const facts = Object.entries(labels).flatMap(([property, label]): ProfileFacts[] => {
    const candidates = (subject.statements[property] ?? []) as Stmt[];
    const values = bestRank(candidates.filter((part) => part.property.id === property))
      .slice(0, 24)
      .flatMap((part) => {
        const fact = characterFact(part, read, locale);
        return fact ? [fact] : [];
      });
    if (property === 'schema:alternateName') values.push(...otherNames(subject, locale, displayed, original?.text));
    if (!values.length) return [];
    return [{ property, label, values }];
  });
  const statementId = pageDocumentReferences(subject, ['schema:abstract'], locale)[0]?.candidate;
  const statement = subject.statements['schema:abstract']?.find((candidate) => candidate.id === statementId);
  const body = statement && statementDocument(subject.id, statement, read.documents);
  const descriptionLevel = statement ? spoilerLevel(statement as Stmt) : 0;
  const excerpt = body && descriptionLevel <= 2 ? documentExcerpt(body, 1200, { maxParagraphs: 4 }) : undefined;
  const language =
    statement?.value.type === 'value' && isRecord(statement.value.content)
      ? statement.value.content.language
      : undefined;
  return {
    facts,
    ...(original && original.text !== displayed ? { original: original.text, originalLanguage: original.lang } : {}),
    ...(summary.text.trim() && summary.text !== displayed
      ? { summary: { text: summary.text, ...(summary.lang ? { lang: summary.lang } : {}) } }
      : {}),
    ...(statement && excerpt?.text
      ? {
          description: {
            text: excerpt.complete ? excerpt.text : excerpt.text + '…',
            level: descriptionLevel,
            ...(typeof language === 'string' ? { lang: language } : {}),
          },
        }
      : {}),
  };
}
