import type { SubjectRead } from '@rezics/client';
import { m } from '../../../paraglide/messages.js';
import { characterFragment } from '../../catalogue/game-content-visit';
import { coverOf } from '../../../media/summary';
import { CAST_PROPERTIES, CHARACTER_QUALIFIER, VOICE_PROPERTY } from '../../../subject/cast';
import { LANGUAGE_PROPERTY, languageName } from '../../../subject/language';
import { relationTargetHref } from '../edition-work';
import { creditQualifierLabels, visibleCreditQualifier } from '../../../subject/qualified-relations';
import { ageText, relatedTarget, spoilerLevel, type CharacterProfileExcerpt } from './profile';
import type { Item, OverviewValue, Section } from '../overview-context';
import { withSubjectVisitReturn } from '../subject-visit-navigation';
import { relationItemRows } from '../relation-item-identity';
import { pageText, isRecord, type Stmt } from '../reading-values';
import type { CharacterDetail, CharacterFactValue, CharacterSpoilerLevel, WorkCharacter } from './view';

export const characterProperty = 'schema:character';
export const characterType = 'wd:Q95074';

export function characterTarget(row: Record<string, unknown>) {
  if (
    typeof row.target === 'string' &&
    isRecord(row.summary) &&
    row.summary.id === row.target &&
    (row.summary.type ?? row.type) === characterType &&
    isRecord(row.statement) &&
    typeof row.statement.id === 'string' &&
    (row.statement.rank === 'normal' || row.statement.rank === 'preferred') &&
    isRecord(row.statement.property) &&
    row.statement.property.id === characterProperty &&
    row.statement.property.data_type === 'wikibase-item' &&
    isRecord(row.statement.value) &&
    row.statement.value.type === 'value' &&
    row.statement.value.content === row.target &&
    Array.isArray(row.statement.qualifiers)
  )
    return row.target;
}

// VNDB's "main" is the protagonist. Keep "primary" distinct, even when the
// native relation summary supplies a translated role instead of its English label.
const groups: [WorkCharacter['role'], string[]][] = [
  [
    'protagonists',
    [
      'main',
      'protagonist',
      '主角',
      '主人公',
      '주인공',
      'protagonistin',
      'protagonisten',
      'protagonista',
      'protagonistas',
      'protagoniste',
      'protagonistes',
    ],
  ],
  [
    'main',
    [
      'primary',
      'main character',
      '主要角色',
      '主要キャラクター',
      '주요 등장인물',
      'hauptfigur',
      'hauptfiguren',
      'personaje principal',
      'personajes principales',
      'personnage principal',
      'personnages principaux',
    ],
  ],
  [
    'side',
    [
      'side',
      'side character',
      'supporting character',
      '配角',
      '脇役',
      '조연',
      'nebenfigur',
      'nebenfiguren',
      'personaje secundario',
      'personajes secundarios',
      'personnage secondaire',
      'personnages secondaires',
    ],
  ],
  [
    'appearance',
    [
      'appears',
      '登场角色',
      '登場角色',
      '登場キャラクター',
      '登場人物',
      '등장인물',
      'tritt auf',
      'weitere auftritte',
      'aparece',
      'otras apariciones',
      'apparaît',
      'autres apparitions',
    ],
  ],
];

function roleOf(item: Item): WorkCharacter['role'] {
  const role = item.qualified?.find((entry) => entry.property === 'wdt:P3831' && entry.subject)?.subject?.label;
  const label = role?.normalize().trim().toLowerCase();
  return (label && groups.find(([, names]) => names.includes(label))?.[0]) || 'other';
}

type Destination = (id: string, label: string, performance?: string) => string;
type Performance = {
  person: string;
  name: string;
  lang?: string;
  kind: 'voice' | 'actor';
  statement: string;
  languages: string[];
  creditedAs?: string;
  role?: string;
  part?: string;
  parts: string[];
  level: number;
};

function itemQualifiers(statement: Stmt, property: string) {
  return statement.qualifiers.flatMap((snak) =>
    snak.property.id === property &&
    snak.property.data_type === 'wikibase-item' &&
    snak.value.type === 'value' &&
    typeof snak.value.content === 'string'
      ? [snak.value.content]
      : [],
  );
}

/** A cast statement must name this exact character on this work, independently of the appearance's spoiler level. */
export function characterPerformances(
  work: Pick<SubjectRead, 'subject' | 'related'>,
  appearances: ReadonlySet<string>,
  locale: string,
) {
  const byCharacter = new Map<string, Performance[]>();
  for (const property of CAST_PROPERTIES) {
    for (const part of (work.subject.statements[property] ?? []) as Stmt[]) {
      const person = part.value.content;
      if (
        part.property.id !== property ||
        part.property.data_type !== 'wikibase-item' ||
        (part.rank !== 'normal' && part.rank !== 'preferred') ||
        part.value.type !== 'value' ||
        typeof person !== 'string'
      )
        continue;
      const level = spoilerLevel(part);
      if (level > 2) continue;
      const characters = new Set(itemQualifiers(part, CHARACTER_QUALIFIER).filter((id) => appearances.has(id)));
      if (!characters.size) continue;
      const target = relatedTarget(work.related, person);
      if (target?.type !== 'schema:Person' && target?.type !== 'schema:Organization') continue;
      const name = pageText(target.labels, locale);
      if (!name.text.trim()) continue;

      const languages = new Set<string>();
      const names = new Set<string>();
      for (const qualifier of part.qualifiers) {
        const { content, type } = qualifier.value;
        if (type !== 'value' || typeof content !== 'string' || qualifier.property.data_type !== 'string') continue;
        if (qualifier.property.id === LANGUAGE_PROPERTY) {
          const language = languageName(content, locale);
          if (language) languages.add(language);
        }
        if (
          qualifier.property.id === 'wdt:P1932' &&
          content.trim() &&
          visibleCreditQualifier('wdt:P1932', content, name.text)
        )
          names.add(content);
      }
      const labels = (ids: string[]) =>
        ids
          .map((id) => pageText(relatedTarget(work.related, id)?.labels, locale).text)
          .filter(Boolean)
          .join(' · ');
      const parts = itemQualifiers(part, 'wdt:P518');
      const partName = labels(parts);
      const role = labels(itemQualifiers(part, 'wdt:P3831'));
      for (const id of characters) {
        const list = byCharacter.get(id) ?? [];
        if (list.length >= 24) continue;
        list.push({
          person,
          name: name.text,
          ...(name.lang ? { lang: name.lang } : {}),
          languages: [...languages],
          statement: part.id,
          kind: property === VOICE_PROPERTY ? 'voice' : 'actor',
          ...(names.size ? { creditedAs: [...names].join(' · ') } : {}),
          ...(partName ? { part: partName } : {}),
          ...(role ? { role } : {}),
          parts,
          level,
        });
        byCharacter.set(id, list);
      }
    }
  }
  return Object.fromEntries(byCharacter);
}

function appearanceFacts(
  item: Item,
  statement: Stmt,
  group: WorkCharacter['role'],
  locale: string,
  destination: Destination,
) {
  const labels = creditQualifierLabels(locale);
  const facts: CharacterDetail['facts'] = [];
  const ages = statement.qualifiers.flatMap((snak) => {
    if (snak.property.id !== 'wdt:P3629' || snak.property.data_type !== 'quantity' || snak.value.type !== 'value')
      return [];
    const age = ageText(snak.value.content, locale);
    return age ? [{ text: age }] : [];
  });
  if (ages.length)
    facts.push({
      property: 'wdt:P3629',
      label: m.subject_character_appearance_age({}, { locale: locale as never }),
      values: ages,
    });
  for (const property of ['wdt:P518', 'wdt:P1932', 'wdt:P3831']) {
    const entries = item.qualified?.filter((entry) => entry.property === property) ?? [];
    if (property === 'wdt:P3831' && group !== 'other' && entries.length === 1) continue;
    const values = entries.flatMap((entry): CharacterFactValue[] => {
      const text = entry.subject?.label || entry.value;
      if (!text || !visibleCreditQualifier(property, text, item.label.text)) return [];
      if (entry.subject) return [{ text, href: destination(entry.subject.id, text) }];
      return property === 'wdt:P1932' ? [{ text }] : [];
    });
    if (values.length) facts.push({ property, label: labels[property]!, values });
  }
  return facts;
}

function visibleDetail(
  profile: CharacterProfileExcerpt | undefined,
  level: CharacterSpoilerLevel,
  destination: Destination,
): CharacterDetail {
  return {
    facts:
      profile?.facts.flatMap(({ property, label, values }) => {
        const names = new Set<string>();
        const visible = values.flatMap(({ target, level: required, ...value }): CharacterFactValue[] => {
          if (required > level) return [];
          if (property === 'schema:alternateName') {
            if (names.has(value.text)) return [];
            names.add(value.text);
          }
          return [target ? { ...value, href: destination(target, value.text) } : value];
        });
        return visible.length ? [{ property, label, values: visible }] : [];
      }) ?? [],
    ...(profile?.original ? { original: profile.original } : {}),
    ...(profile?.originalLanguage ? { originalLanguage: profile.originalLanguage } : {}),
    ...(profile?.description && profile.description.level <= level ? { description: profile.description } : {}),
  };
}

export function workCharacterRows(
  items: readonly Item[],
  section: Extract<Section, { ok: true }>,
  value: Pick<OverviewValue, 'locale' | 'unlabelled' | 'context'>,
  level: CharacterSpoilerLevel,
  returnTo?: string,
): WorkCharacter[] {
  const rows = relationItemRows(section.body.relations, 'relations');
  const statements = new Map(
    (rows ?? []).flatMap((row) => {
      const target = characterTarget(row);
      const statement = row.statement as Stmt;
      return target ? [[statement.id, { target, statement }] as const] : [];
    }),
  );
  const profiles = section.body.characterProfiles as Record<string, CharacterProfileExcerpt> | undefined;
  const cast = section.body.characterPerformances as Record<string, Performance[]> | undefined;
  return items.flatMap((item): WorkCharacter[] => {
    const row = item.statement ? statements.get(item.statement) : undefined;
    if (!row || row.target !== item.id || item.summary?.id !== item.id) return [];
    const { statement } = row;
    const required = spoilerLevel(statement);
    if (required > level) return [];
    const label = item.summary.label;
    const name = item.label.text || (typeof label === 'string' ? label : label?.value) || value.unlabelled;
    const lang = item.label.lang || (label && typeof label === 'object' ? label.language : undefined);
    const destination: Destination = (id, text, performance) => {
      const href = relationTargetHref({ id, label: text }, value.locale, value.context);
      if (!returnTo) return href;
      const fragment = characterFragment(
        item.id,
        statement.id,
        performance ? { person: id, statement: performance } : undefined,
      );
      return withSubjectVisitReturn(href, returnTo.split('#')[0] + fragment, value.locale);
    };
    const profile = profiles && Object.hasOwn(profiles, item.id) ? profiles[item.id] : undefined;
    const detail = visibleDetail(profile, level, destination);
    const role = roleOf(item);
    detail.facts.unshift(...appearanceFacts(item, statement, role, value.locale, destination));
    const description = item.summary.description;
    const summary =
      profile?.summary ?? (description?.value ? { text: description.value, lang: description.language } : undefined);
    const performances = cast && Object.hasOwn(cast, item.id) ? cast[item.id] : undefined;
    const appearanceParts = itemQualifiers(statement, 'wdt:P518');
    const matched =
      performances?.filter(
        ({ parts }) => !parts.length || !appearanceParts.length || parts.some((part) => appearanceParts.includes(part)),
      ) ?? [];
    const hasSpoilers = Boolean(
      profile?.description?.level ||
      profile?.facts.some((fact) => fact.values.some((entry) => entry.level > 0)) ||
      matched.some((credit) => credit.level > 0),
    );
    return [
      {
        ...detail,
        key: statement.id,
        id: item.id,
        level: required,
        hasSpoilers,
        name,
        ...(lang ? { lang } : {}),
        ...(summary && summary.text !== name && summary.text !== detail.description?.text ? { summary } : {}),
        role,
        href: destination(item.id, name),
        performances: matched.flatMap(({ level: needed, name, person, parts: _parts, ...credit }) => {
          if (needed > level) return [];
          return [{ ...credit, person, text: name, href: destination(person, name, credit.statement) }];
        }),
        portrait: coverOf(item.summary),
      },
    ];
  });
}
