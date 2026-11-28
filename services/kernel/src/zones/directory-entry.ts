import { MAX_ZONE_DIRECTORY_SECTIONS, planReads, platformRegistry, UI_LOCALES } from '@rezics/composition';
import { ProblemError } from '../http/problem-error.ts';
import type { ZoneDirectoryPage } from './contract.ts';
import type { ZoneHead } from './resource-head.ts';
import { publicDocument, zonePublic, zoneReadable, zoneWithheld } from './resource-projection.ts';

type DirectoryEntry = ZoneDirectoryPage['zones'][number];

function sourceFreeDocument(row: ZoneHead, index: number) {
  if (index < 0 || zoneWithheld(row, `/pages/${index}/route`) || zoneWithheld(row, `/pages/${index}/document`)) return;
  try {
    const document = publicDocument(row, index);
    if (Object.keys(planReads(platformRegistry, document, { subject: null }).reads).length === 0) return document;
  } catch (error) {
    // Native page reads conceal documents with a withheld structural value.
    if (!(error instanceof ProblemError && error.code === 'not_found')) throw error;
  }
}

function disclosedTitle(value: unknown): string | Record<string, string> | undefined {
  if (typeof value === 'string') return value.trim() ? value : undefined;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string' && !!entry[1].trim(),
  );
  if (entries.length) return Object.fromEntries(entries);
}

/** Project only authored directory copy and named, readable static destinations from the authorized head. */
export function projectZoneDirectoryEntry(row: ZoneHead): DirectoryEntry | undefined {
  if (row.visibility !== 'public' || !zoneReadable(row) || !row.configuration || !row.mounts) return;
  const { pages, introductions: authored } = row.configuration;
  const home = sourceFreeDocument(
    row,
    pages.findIndex((page) => page.route === ''),
  );
  if (!home) return;

  const { id, labels, primaryLanguage, navigation } = zonePublic(row);
  if (!Object.values(labels).some((label) => label?.trim())) return;
  const introductions: NonNullable<DirectoryEntry['introductions']> = {};
  for (const locale of UI_LOCALES) {
    const text = authored?.[locale];
    if (text && !zoneWithheld(row, `/introductions/${locale}`)) introductions[locale] = text;
  }

  const sections: DirectoryEntry['sections'] = [];
  const publicRoutes = new Set(navigation.map(({ route }) => route));
  publicRoutes.delete('');
  for (const node of home.content) {
    if (sections.length >= MAX_ZONE_DIRECTORY_SECTIONS) break;
    const route = node.props.moreRoute;
    if (node.type !== 'Section' || typeof route !== 'string' || !publicRoutes.has(route)) continue;
    const title = disclosedTitle(node.props.title);
    if (title === undefined) continue;
    publicRoutes.delete(route);
    if (
      sourceFreeDocument(
        row,
        pages.findIndex((page) => page.route === route),
      )
    )
      sections.push({ route, title });
  }
  return {
    id,
    labels,
    ...(primaryLanguage === undefined ? {} : { primaryLanguage }),
    ...(Object.keys(introductions).length > 0 ? { introductions } : {}),
    sections,
  };
}
