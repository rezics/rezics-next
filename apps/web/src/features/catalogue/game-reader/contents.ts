import type { KernelClient, SubjectLinksResponse } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { encodedBytes } from '../release-fidelity/encoding';
import { gameTarget, gameUuid } from '../game-profile';
import { gameSources } from './external';
import { spoilerLevel } from '../../pages/shared';

export const gameMemberships = {
  edition: { type: 'rezics:GameEdition', property: 'rezics:editionOfGame' },
  bundle: { type: 'rezics:GameBundle', property: 'rezics:bundleOfGame' },
  addon: { type: 'wd:Q209163', property: 'wdt:P8646' },
} as const;
export type Membership = keyof typeof gameMemberships;
export type GameDefinitions = Pick<Release, 'properties' | 'types'>;
export type ContentAddress = {
  id: string;
  context: string;
  group: Membership | 'included' | 'packages';
  cursor?: string;
};
export const packageRequirement = 'rezics:requires';
const versionConstraint = 'rezics:versionConstraint';
const packageHolders = ['rezics:Package', 'rezics:PackageRelease'];
export const includedProperty = 'rezics:includedWork';
export type GameContentItem = {
  statement: string;
  spoiler: number;
  requirement?: { versions: string[]; sources: string[]; digest: string };
  summary: SubjectLinksResponse['links'][number]['summary'] | null;
};
export type GameContentWindow =
  | { ok: false; reason: 'withheld' | 'unavailable' | 'invalid' }
  | {
      ok: true;
      rows: GameContentItem[];
      next: string | null;
      count?: SubjectLinksResponse['count'];
      caughtUp: boolean;
    };

export function packageRequirementsAdmitted(release: GameDefinitions, type: string) {
  const field = release.properties[packageRequirement];
  return (
    field?.datatype === 'wikibase-item' &&
    !!field.relation?.inverse &&
    field.relation.inverse !== 'none' &&
    gameTarget(release, packageRequirement, type) &&
    field.qualifiers?.includes(versionConstraint) &&
    release.properties[versionConstraint]?.datatype === 'string' &&
    packageHolders.some((holder) => release.types[holder]?.properties.includes(packageRequirement))
  );
}

export function gameMembershipAdmitted(release: GameDefinitions, group: Membership, work: string) {
  const { type, property } = gameMemberships[group];
  const field = release.properties[property];
  return (
    !!release.types[type]?.properties.includes(property) &&
    field?.datatype === 'wikibase-item' &&
    !!field.relation?.inverse &&
    field.relation.inverse !== 'none' &&
    gameTarget(release, property, work)
  );
}

export function validContentAddress(input: ContentAddress) {
  return (
    !!input &&
    gameUuid.test(input.id) &&
    gameUuid.test(input.context) &&
    (input.group === 'included' || input.group === 'packages' || Object.hasOwn(gameMemberships, input.group)) &&
    (input.cursor === undefined ||
      (typeof input.cursor === 'string' && input.cursor.length > 0 && input.cursor.length <= 4096))
  );
}

export function versionRequirements(parts: import('./model').GameStatement['qualifiers']) {
  const versions: string[] = [];
  for (const part of parts) {
    if (
      part.property.id !== versionConstraint ||
      part.property.data_type !== 'string' ||
      part.value.type !== 'value' ||
      typeof part.value.content !== 'string' ||
      !part.value.content.trim()
    )
      return;
    versions.push(part.value.content);
  }
  return versions;
}

const limit = 20;
/** The mounted work supplies the admitted groups. Each window reads only its own directed native relation. */
export async function readGameContent(
  client: KernelClient,
  address: ContentAddress,
  locale: string,
): Promise<GameContentWindow> {
  if (!validContentAddress(address)) return { ok: false, reason: 'invalid' };
  try {
    const { id, context, group, cursor } = address;
    const expected =
      group === 'included'
        ? undefined
        : group === 'packages'
          ? { property: packageRequirement, types: packageHolders }
          : { property: gameMemberships[group].property, types: [gameMemberships[group].type] };
    const property = expected?.property ?? includedProperty;
    const query = { context, property, language: locale, limit, ...(cursor ? { cursor } : {}) };
    const endpoint = client.subjects({ id });
    const options = { query, fetch: { cache: 'no-store' as const, redirect: 'manual' as const } };
    const response = expected ? await endpoint.links.get(options) : await endpoint.relations.get(options);
    if (response.status !== 200 || !response.data)
      return {
        ok: false,
        reason: [403, 404, 308].includes(response.status)
          ? 'withheld'
          : [400, 409].includes(response.status)
            ? 'invalid'
            : 'unavailable',
      };
    const page = response.data;
    if (
      'links' in page !== !!expected ||
      typeof page.freshness?.caught_up !== 'boolean' ||
      encodedBytes(page) > limit * 131072 + 65536 ||
      (page.next !== null &&
        (typeof page.next !== 'string' || !page.next || page.next === cursor || page.next.length > 4096))
    )
      return { ok: false, reason: 'unavailable' };
    const records =
      'links' in page
        ? page.links.map((row) => ({
            holder: row.subject,
            holderType: row.type,
            statement: row.statement,
            property: row.property,
            summary: row.summary,
            fact: row.assertion,
            target: id,
          }))
        : page.relations.map((row) => ({
            holder: id,
            statement: row.statement.id,
            property: row.statement.property.id,
            summary: row.summary,
            fact: row.statement,
            target: row.target,
          }));
    if (records.length > limit) return { ok: false, reason: 'unavailable' };
    const rows: GameContentItem[] = [];
    const seen = new Set<string>();
    for (const record of records) {
      const { statement, holder, summary, fact, target } = record;
      const key = holder + ':' + statement;
      if (
        encodedBytes(record) > 131072 ||
        seen.has(key) ||
        !gameUuid.test(statement) ||
        !gameUuid.test(holder) ||
        record.property !== property ||
        (summary &&
          (!gameUuid.test(summary.id) ||
            (expected ? summary.id !== holder || !expected.types.includes(summary.type) : summary.id !== target))) ||
        (fact &&
          (fact.id !== statement ||
            fact.property.id !== property ||
            fact.property.data_type !== 'wikibase-item' ||
            fact.value.type !== 'value' ||
            fact.value.content !== target ||
            !Array.isArray(fact.qualifiers)))
      )
        return { ok: false, reason: 'unavailable' };
      seen.add(key);
      if (group === 'packages') {
        // Only the exact disclosed dependency can name a package. Never send its synopsis or art.
        if (!fact || !summary?.label?.value.trim() || (fact.rank !== 'normal' && fact.rank !== 'preferred')) continue;
        if (
          !('holderType' in record) ||
          record.holderType !== summary.type ||
          typeof summary.label.language !== 'string' ||
          !fact.rezics.release ||
          !Array.isArray(fact.references)
        )
          return { ok: false, reason: 'unavailable' };
        const versions = versionRequirements(fact.qualifiers);
        if (!versions) continue;
        rows.push({
          statement,
          spoiler: 0,
          summary: {
            id: holder,
            label: summary.label,
            type: summary.type,
            types: summary.types,
            creativeWork: summary.creativeWork,
            cover: null,
          },
          requirement: {
            versions,
            sources: gameSources(fact).map((source) => source.href),
            digest: fact.rezics.release,
          },
        });
        continue;
      }
      rows.push({
        statement,
        spoiler: fact ? spoilerLevel(fact) : 0,
        summary: fact && summary?.label?.value.trim() ? summary : null,
      });
    }
    return {
      ok: true,
      rows,
      next: page.next,
      ...(group !== 'packages' && page.count ? { count: page.count } : {}),
      caughtUp: page.freshness.caught_up,
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
