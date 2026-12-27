import type { SubjectRead } from '@rezics/client';
import { pageDocumentReferences, pickText } from '@rezics/composition';
import { characterFragment } from '../../catalogue/game-content-visit';
import { coverOf } from '../../../media/summary';
import { CHARACTER_QUALIFIER, VOICE_PROPERTY } from '../../../subject/cast';
import { LANGUAGE_PROPERTY, languageName } from '../../../subject/language';
import { relationTargetHref } from '../edition-work';
import { timePresentation } from '../../../subject/reader';
import { quantityPresentation } from '../../../subject/quantity-presentation';
import { documentExcerpt } from '../document-excerpt';
import { statementDocument } from '../documents';
import type { Item, OverviewValue, Section } from '../overview';
import { withSubjectVisitReturn } from '../subject-visit-navigation';
import { relationItemRows } from '../relation-item-identity';
import { bestRank, fieldLabel, pageText, isRecord, type Stmt } from '../shared';
import type { CharacterDetail, CharacterFactValue, CharacterSpoilerLevel, VisualNovelCharacter } from './view';

export const visualNovelType = 'wd:Q689445';
export const characterProperty = 'schema:character';

type ProfileFactValue = CharacterFactValue & { level: number };
type ProfileFacts = { label: string; values: ProfileFactValue[] };
export type CharacterProfileExcerpt = {
  original?: string;
  facts: ProfileFacts[];
  description?: { text: string; lang?: string; level: number };
};

const fieldLabels: Record<string, string> = {
  'schema:alternateName': 'Aliases',
  'schema:birthDate': 'Birth date',
  'rezics:characterBirthday': 'Birthday',
  'rezics:characterAge': 'Stated age',
  'schema:gender': 'Gender',
  'schema:height': 'Height',
  'schema:weight': 'Weight',
  'wdt:P1853': 'Blood type',
  'schema:keywords': 'Traits',
};

function spoilerLevel(statement: Stmt): number {
  let level = 0;
  for (const qualifier of statement.qualifiers) {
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

function characterFact(part: Stmt, read: SubjectRead, locale: string): ProfileFactValue | undefined {
  if (part.value.type !== 'value') return;
  const level = spoilerLevel(part);
  if (level > 2) return;
  const content = part.value.content;
  if (part.property.id === 'rezics:characterBirthday') {
    if (part.property.data_type !== 'string' || typeof content !== 'string' || !/^--[0-9]{2}-[0-9]{2}$/u.test(content))
      return;
    // A leap year supplies a format-only calendar anchor for February 29.
    const monthDay = content.slice(2);
    const date = new Date(`2000-${monthDay}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(5, 10) !== monthDay) return;
    return {
      text: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date),
      level,
    };
  }
  if (part.property.data_type === 'wikibase-item' && typeof content === 'string') {
    const related = Object.hasOwn(read.related, content) ? read.related[content] : undefined;
    const label = pickText(related?.labels ?? {}, locale);
    if (label.text)
      return {
        text: label.text,
        level,
        ...(label.lang ? { lang: label.lang } : {}),
        href: relationTargetHref({ id: content, label: label.text }, locale),
      };
  }
  if (part.property.data_type === 'monolingualtext' && isRecord(content) && typeof content.text === 'string') {
    return { text: content.text, level, ...(typeof content.language === 'string' ? { lang: content.language } : {}) };
  }
  if (part.property.data_type === 'time') {
    const date = timePresentation(part.value, locale);
    if (date.state === 'supported') return { text: date.text, level };
  }
  if (part.property.data_type === 'quantity' && isRecord(content)) {
    const amount = quantityPresentation(content, read.related, locale);
    if (amount) return { text: amount.numbers + (amount.unitLabel ? ` ${amount.unitLabel}` : ''), level };
  }
  if (typeof content === 'string' && content.trim()) return { text: content, level };
}

/** Project only public profile facts and the statement-bound non-spoiler document excerpt. */
export function characterProfileExcerpt(read: SubjectRead, locale: string): CharacterProfileExcerpt {
  const subject = read.subject;
  const facts = Object.entries(fieldLabels).flatMap(([property, fallback]): ProfileFacts[] => {
    const values = bestRank((subject.statements[property] ?? []) as Stmt[])
      .slice(0, 24)
      .flatMap((part) => {
        const fact = characterFact(part, read, locale);
        return fact ? [fact] : [];
      });
    const propertyLabel = Object.hasOwn(read.related, property) ? read.related[property]?.labels : undefined;
    return values.length
      ? [{ label: fieldLabel(pageText(propertyLabel, locale), locale).text || fallback, values }]
      : [];
  });
  const displayed = pickText(subject.labels, locale).text;
  const original = subject.labels.ja;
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
    ...(original && original !== displayed ? { original } : {}),
    ...(statement && excerpt?.text
      ? {
          description: {
            text: excerpt.complete ? excerpt.text : `${excerpt.text}…`,
            level: descriptionLevel,
            ...(typeof language === 'string' ? { lang: language } : {}),
          },
        }
      : {}),
  };
}

function roleOf(item: Item): VisualNovelCharacter['role'] {
  const role = item.qualified?.find((entry) => entry.property === 'wdt:P3831')?.subject?.label;
  switch (role?.trim().toLowerCase()) {
    case 'main':
    case 'protagonist':
      return 'protagonists';
    case 'primary':
      return 'main';
    case 'side':
      return 'side';
    case 'appears':
      return 'appearance';
    default:
      return 'other';
  }
}

function visibleDetail(details: CharacterProfileExcerpt | undefined, level: CharacterSpoilerLevel): CharacterDetail {
  return {
    facts:
      details?.facts.flatMap((fact) => {
        const values = fact.values.filter((entry) => entry.level <= level);
        return values.length ? [{ label: fact.label, values }] : [];
      }) ?? [],
    ...(details?.original ? { original: details.original, originalLanguage: 'ja' } : {}),
    ...(details?.description && details.description.level <= level ? { description: details.description } : {}),
  };
}

type Performance = {
  person: string;
  name: string;
  lang?: string;
  languages: string[];
  level: number;
};

/** Only this work's disclosed voice statements can identify a performer for one of its characters. */
export function characterVoices(
  work: Pick<SubjectRead, 'subject' | 'related'>,
  appearances: ReadonlySet<string>,
  locale: string,
) {
  const byCharacter = new Map<string, Performance[]>();
  const voices = (work.subject.statements[VOICE_PROPERTY] ?? []) as Stmt[];
  for (const part of bestRank(voices)) {
    const level = spoilerLevel(part);
    const person = part.value.content;
    if (
      part.property.id !== VOICE_PROPERTY ||
      part.property.data_type !== 'wikibase-item' ||
      part.value.type !== 'value' ||
      typeof person !== 'string' ||
      level > 2
    )
      continue;
    const target = Object.hasOwn(work.related, person) ? work.related[person] : undefined;
    if (
      !target ||
      (target.type !== 'schema:Person' && target.type !== 'schema:Organization') ||
      ('id' in target && target.id !== person) ||
      ('redirect' in target && target.redirect != null && target.redirect !== person)
    )
      continue;
    const name = pageText(target.labels, locale);
    if (!name.text.trim()) continue;
    const characters = new Set<string>();
    const languages = new Set<string>();
    for (const qualifier of part.qualifiers) {
      const content = qualifier.value.content;
      if (qualifier.value.type !== 'value' || typeof content !== 'string') continue;
      if (
        qualifier.property.id === CHARACTER_QUALIFIER &&
        qualifier.property.data_type === 'wikibase-item' &&
        appearances.has(content)
      )
        characters.add(content);
      if (qualifier.property.id === LANGUAGE_PROPERTY && qualifier.property.data_type === 'string') {
        const language = languageName(content, locale);
        if (language) languages.add(language);
      }
    }
    for (const id of characters) {
      const list = byCharacter.get(id) ?? [];
      if (list.length >= 24) continue;
      list.push({
        person,
        name: name.text,
        ...(name.lang ? { lang: name.lang } : {}),
        languages: [...languages],
        level,
      });
      byCharacter.set(id, list);
    }
  }
  return Object.fromEntries(byCharacter);
}

export function visualNovelCharacterRows(
  items: readonly Item[],
  section: Extract<Section, { ok: true }>,
  value: Pick<OverviewValue, 'locale' | 'unlabelled' | 'context'>,
  level: CharacterSpoilerLevel,
  returnTo?: string,
): VisualNovelCharacter[] {
  const rows = relationItemRows(section.body.relations, 'relations');
  const statements = new Map(
    (rows ?? []).flatMap((row) =>
      isRecord(row.statement) && typeof row.statement.id === 'string'
        ? [[row.statement.id, row.statement as Stmt] as const]
        : [],
    ),
  );
  const profiles = section.body.visualNovelCharacterProfiles as Record<string, CharacterProfileExcerpt> | undefined;
  const voices = section.body.visualNovelCharacterVoices as Record<string, Performance[]> | undefined;
  return items.flatMap((item): VisualNovelCharacter[] => {
    const statement = item.statement ? statements.get(item.statement) : undefined;
    if (!statement || spoilerLevel(statement) > level) return [];
    const name = item.label.text || value.unlabelled;
    const appearance = returnTo ? returnTo.split('#')[0] + characterFragment(item.id, statement.id) : '';
    const destination = (id: string, label: string, voice?: string) =>
      withSubjectVisitReturn(
        relationTargetHref({ id, label }, value.locale, value.context),
        appearance + (voice ? '-voice-' + voice : ''),
        value.locale,
      );
    const detail = visibleDetail(profiles && Object.hasOwn(profiles, item.id) ? profiles[item.id] : undefined, level);
    detail.facts = detail.facts.map((fact) => ({
      ...fact,
      values: fact.values.map((entry) => {
        if (!entry.href) return entry;
        const target = new URL(entry.href, 'https://rezics.invalid').pathname.split('/')[3];
        return target ? { ...entry, href: destination(target, entry.text) } : entry;
      }),
    }));
    const role = item.qualified?.find((entry) => entry.property === 'wdt:P3831');
    const age = item.qualified?.find((entry) => entry.property === 'wdt:P3629')?.quantity?.presentation;
    const group = roleOf(item);
    if (age)
      detail.facts.unshift({
        label: 'Age',
        values: [{ text: age.numbers + (age.unitLabel ? ` ${age.unitLabel}` : '') }],
      });
    if (role?.subject && group === 'other')
      detail.facts.unshift({ label: 'Role', values: [{ text: role.subject.label }] });
    return [
      {
        ...detail,
        key: statement.id,
        id: item.id,
        name,
        ...(item.label.lang ? { lang: item.label.lang } : {}),
        role: group,
        href: destination(item.id, name),
        voices:
          voices && Object.hasOwn(voices, item.id)
            ? voices[item.id]!.flatMap((voice) =>
                voice.level <= level
                  ? [
                      {
                        text: voice.name,
                        ...(voice.lang ? { lang: voice.lang } : {}),
                        href: destination(voice.person, voice.name, voice.person),
                        languages: voice.languages,
                      },
                    ]
                  : [],
              )
            : [],
        portrait: coverOf(item.summary),
      },
    ];
  });
}
