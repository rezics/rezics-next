import { zonePageIndex, type CompositionDocument } from '@rezics/composition';
import { ProblemError } from '../http/problem-error.ts';
import type { ZonePublic } from './contract.ts';
import type { ZoneHead } from './resource-head.ts';

/** Separate lifecycle evidence survives all ordinary resource state changes. */
export function zoneWithheld(row: ZoneHead, pointer: string): boolean {
  const value = row.withholding;
  if (value === null || typeof value !== 'object') return false;
  for (let path = pointer; ; path = path.slice(0, path.lastIndexOf('/'))) {
    if (Object.hasOwn(value, path)) return true;
    if (path === '') return false;
  }
}
export function zoneReadable(row: ZoneHead): boolean {
  return row.state === 'active' && row.configuration !== null && !zoneWithheld(row, '');
}

export function zonePageVisible(row: ZoneHead, index: number) {
  if (index < 0) return false;
  const base = `/pages/${index}`;
  return (
    !zoneWithheld(row, `${base}/id`) && !zoneWithheld(row, `${base}/route`) && !zoneWithheld(row, `${base}/document`)
  );
}

/** Only one exact spelling is needed. Withholding one alias leaves the other spellings intact. */
function disclosedPageIndex(row: ZoneHead, path: string): number {
  const pages = row.configuration!.pages;
  const index = zonePageIndex(pages, path);
  if (!zonePageVisible(row, index)) return -1;
  const page = pages[index]!;
  if (page.route !== path && zoneWithheld(row, `/pages/${index}/aliases/${page.aliases!.indexOf(path)}`)) return -1;
  return index;
}

export type ZonePageTarget = { path: string } | { id: string };

export function publicZonePage(row: ZoneHead, target: ZonePageTarget) {
  const pages = row.configuration!.pages;
  const index = 'id' in target ? pages.findIndex(({ id }) => id === target.id) : disclosedPageIndex(row, target.path);
  if (!zonePageVisible(row, index)) throw new ProblemError('not_found');
  const { id, route } = pages[index]!;
  // Redaction can conceal the entire document even when its navigation item is visible.
  return { id, route, document: publicDocument(row, index) };
}

/** Only the explicitly closed shell crosses the metadata boundary. */
export function zonePublic(row: ZoneHead): ZonePublic {
  const configuration = row.configuration;
  if (!configuration) throw new ProblemError('not_found');
  const labels: ZonePublic['labels'] = { ...configuration.labels };
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    if (zoneWithheld(row, `/labels/${key}`)) delete labels[key];
  }
  const homeIndex = configuration.pages.findIndex((page) => page.route === '');
  const home = configuration.pages[homeIndex];
  const appearance: ZonePublic['appearance'] = {
    ...(zonePageVisible(row, homeIndex)
      ? ((home?.document.root.props.appearance as ZonePublic['appearance'] | undefined) ?? {})
      : {}),
  };
  for (const key of Object.keys(appearance) as (keyof typeof appearance)[]) {
    if (zoneWithheld(row, `/pages/${homeIndex}/document/root/props/appearance/${key}`)) delete appearance[key];
  }
  return {
    id: row.id,
    revision: row.revision,
    labels,
    primaryLanguage: zoneWithheld(row, '/primaryLanguage') ? null : configuration.primaryLanguage,
    visibility: row.visibility,
    appearance,
    ...(configuration.sidebar && !zoneWithheld(row, '/sidebar') ? { sidebar: true } : {}),
    ...(configuration.headerMode && !zoneWithheld(row, '/headerMode') ? { headerMode: configuration.headerMode } : {}),
    navigation: configuration.pages
      .filter((_, index) => zonePageVisible(row, index))
      .map((page) => ({ route: page.route })),
  };
}

/** Copy the admitted document, never the retained original. Appearance tokens are omitted;
 * covered text is empty safe text. Unexpected covered subtrees conceal the page. */
export function publicDocument(row: ZoneHead, index: number): CompositionDocument {
  const document = structuredClone(row.configuration!.pages[index]!.document);
  const base = `/pages/${index}/document`;
  const appearance = `${base}/root/props/appearance`;
  function redact(value: object, pointer: string) {
    for (const [key, child] of Object.entries(value)) {
      const path = `${pointer}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
      if (zoneWithheld(row, path)) {
        if (path === appearance || path.startsWith(`${appearance}/`)) Reflect.deleteProperty(value, key);
        else if (typeof child === 'string' && !/\/props\/geo\//.test(path)) Reflect.set(value, key, '');
        else throw new ProblemError('not_found');
      } else if (key === 'moreRoute' && typeof child === 'string' && child) {
        // Section links and the directory use the same canonical path as navigation.
        const target = disclosedPageIndex(row, child);
        const route = target >= 0 ? row.configuration!.pages[target]!.route : undefined;
        if (route) Reflect.set(value, key, route);
        else Reflect.deleteProperty(value, key);
      } else if (child !== null && typeof child === 'object') redact(child, path);
    }
  }
  redact(document, base);
  return document;
}
