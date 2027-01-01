import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { typeExtends, type Release } from '@rezics/definitions/contract';
import { editionProperty, gameReleaseTarget, gameReleaseType } from '../work-release-cards';
import { gameReaderEditionPage, type GameReaderReady, type GameStatement } from '../game-reader/model';

const platformProperty = 'schema:gamePlatform';
const tierProperties = ['rezics:gameMinimumSystemRequirements', 'rezics:gameRecommendedSystemRequirements'] as const;
const componentProperties = [
  'rezics:gameRequirementOperatingSystem',
  'rezics:gameRequirementArchitecture',
  'rezics:gameRequirementProcessor',
  'rezics:gameRequirementGraphics',
  'rezics:gameRequirementMemory',
  'rezics:gameRequirementStorage',
] as const;

export type RequirementDefinitions = Pick<Release, 'types' | 'properties'>;
export type RequirementSubject = Pick<SubjectRead, 'subject' | 'related'>;
export type Platform = { id: string; label: string; language: string | null };
const device = 'rezics:gameDeviceTest';
type RequirementTier = (typeof tierProperties)[number];

function requirementsEdition(definitions: RequirementDefinitions, type: string): boolean {
  const properties = definitions.types[type]?.properties;
  return (
    !!properties?.includes(editionProperty) &&
    tierProperties.some((property) => properties.includes(property)) &&
    typeExtends(definitions, type, gameReleaseType)
  );
}

export function gameRequirementsScope(definitions: RequirementDefinitions, type: string): 'release' | 'work' | null {
  const descriptor = definitions.types[type];
  if (!descriptor) return null;
  if (typeExtends(definitions, type, gameReleaseType))
    return tierProperties.some(
      (property) =>
        descriptor.properties.includes(property) && definitions.properties[property]?.datatype === 'wikibase-item',
    )
      ? 'release'
      : null;
  const workLink = definitions.properties[editionProperty];
  if (!workLink?.relation?.inverse || workLink.relation.inverse === 'none' || !gameReleaseTarget(definitions, type))
    return null;
  // The work descriptor includes inverse-link holder types. Their property definitions stay on those holders' pages.
  return requirementsEdition(definitions, gameReleaseType) ? 'work' : null;
}

function isUnspoiled(statement: GameStatement): boolean {
  return statement.qualifiers.every(({ property, value }) => {
    if (property.id !== 'rezics:spoilerLevel') return true;
    if (value.type !== 'value') return false;
    const content = value.content;
    return (
      typeof content === 'object' &&
      content !== null &&
      'amount' in content &&
      typeof content.amount === 'string' &&
      /^[+-]0(?:\.0+)?$/.test(content.amount)
    );
  });
}

function itemOf(statement: GameStatement, property: string): string | undefined {
  return statement.property.id === property &&
    statement.property.data_type === 'wikibase-item' &&
    statement.value.type === 'value' &&
    (statement.rank === 'normal' || statement.rank === 'preferred') &&
    typeof statement.value.content === 'string' &&
    isUnspoiled(statement)
    ? statement.value.content
    : undefined;
}

export type PlatformRequirements = {
  platform: Platform;
  tests?: GameStatement[];
  tiers: { property: RequirementTier; statements: GameStatement[] }[];
};

/** Each occurrence keeps its original components, sources and accepting digest. */
export function readGameReleaseRequirements(
  read: RequirementSubject,
  definitions: RequirementDefinitions,
  locale: string,
): PlatformRequirements[] {
  const { subject, related } = read;
  if (gameRequirementsScope(definitions, subject.type) !== 'release') return [];
  const platforms = new Map<string, PlatformRequirements>();
  for (const property of [...tierProperties, device] as const) {
    if (!definitions.types[subject.type]?.properties.includes(property)) continue;
    const qualifierIds = definitions.properties[property]?.qualifiers;
    if (!qualifierIds) continue;
    for (const statement of subject.statements[property] ?? []) {
      const id = itemOf(statement, property);
      if (!id || !Object.hasOwn(related, id)) continue;
      const entry = related[id];
      const { text, lang } = pickText(entry?.labels ?? {}, locale);
      if (!text.trim()) continue;
      const hasComponent = statement.qualifiers.some(
        (part) =>
          componentProperties.some((id) => id === part.property.id) &&
          qualifierIds.includes(part.property.id) &&
          part.value.type === 'value' &&
          definitions.properties[part.property.id]?.datatype === part.property.data_type,
      );
      if (!hasComponent) continue;
      let group = platforms.get(id);
      if (!group) {
        group = { platform: { id, label: text, language: lang }, tiers: [] };
        platforms.set(id, group);
      }
      if (property === device) {
        (group.tests ??= []).push(statement);
        continue;
      }
      let tier = group.tiers.find((candidate) => candidate.property === property);
      if (!tier) {
        tier = { property, statements: [] };
        group.tiers.push(tier);
      }
      tier.statements.push(statement);
    }
  }
  return [...platforms.values()];
}

export type RequirementEdition = {
  id: string;
  label: string;
  language: string;
  platforms: Platform[];
};

export function readGameRequirementsWindow(input: {
  read: SubjectRead;
  definitions: RequirementDefinitions;
  digest: string;
  locale: string;
  cursor?: string | undefined;
  status: number;
  body: unknown;
}) {
  const { read, definitions, digest, locale, cursor, status, body } = input;
  const { id, type, context } = read.subject;
  if (gameRequirementsScope(definitions, type) !== 'work') return;
  const page = gameReaderEditionPage(
    {
      ok: true,
      public: read,
      digest,
      admitted: true,
      grain: pickText(definitions.types[type]?.labels ?? {}, locale),
      groups: [],
      unsupported: [],
      editions: [],
      editionTypes: Object.keys(definitions.types).filter((type) => requirementsEdition(definitions, type)),
      editionsAdmitted: true,
      next: null,
      caughtUp: true,
      labels: {},
    },
    { id, type, context, ...(cursor ? { cursor } : {}) },
    status,
    body,
  );
  return page.ok ? { ok: true as const, editions: readGameRequirementEditions(page), next: page.next } : page;
}

/** Filter options come from this admitted inverse window's release cards. */
export function readGameRequirementEditions(page: GameReaderReady): RequirementEdition[] {
  if (!page.admitted || !page.editionsAdmitted || page.editionFailure) return [];
  const cards = page.workReleaseCards?.state === 'available' ? page.workReleaseCards.cards : [];
  const byMembership = new Map(cards.map((card) => [card.membership.id, card]));
  const editions = new Map<string, RequirementEdition>();
  for (const row of page.editions) {
    const { summary, assertion } = row;
    if (
      !summary?.label?.value.trim() ||
      summary.id !== row.subject ||
      !page.editionTypes.includes(summary.type) ||
      !assertion ||
      assertion.id !== row.statement ||
      row.property !== editionProperty ||
      itemOf(assertion, editionProperty) !== page.public.subject.id
    )
      continue;
    let edition = editions.get(summary.id);
    if (!edition) {
      edition = { id: summary.id, label: summary.label.value, language: summary.label.language, platforms: [] };
      editions.set(summary.id, edition);
    }
    const card = byMembership.get(row.statement);
    const field =
      card?.subject === row.subject && card.type === summary.type ? card.fields[platformProperty] : undefined;
    if (field?.state !== 'available') continue;
    for (const statement of field.statements) {
      const id = itemOf(statement, platformProperty);
      if (!id) continue;
      const target = Object.hasOwn(field.related, id) ? field.related[id] : undefined;
      if (target?.id !== id || !target?.label?.value.trim() || edition.platforms.some((platform) => platform.id === id))
        continue;
      edition.platforms.push({ id, label: target.label.value, language: target.label.language });
    }
  }
  return [...editions.values()];
}
