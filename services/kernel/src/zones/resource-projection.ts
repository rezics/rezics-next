import { isCompositionText, platformRegistry, zonePageIndex, type CompositionDocument } from '@rezics/composition';
import { ProblemError } from '../http/problem-error.ts';
import type { ZonePublic } from './contract.ts';
import type { ZoneHead } from './resource-head.ts';
import { pointerTokens } from './takedown.ts';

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

export type ZonePageTarget = { path: string } | { id: string };

/** Classify live document decisions once for this head. Navigation, links and
 * read planning must agree on which pages still have their required structure. */
export function projectZonePages(row: ZoneHead) {
  if (!row.configuration) throw new ProblemError('not_found');
  const { pages } = row.configuration;
  const hidden = new Set<number>();
  const changes = new Map<string, 'omit' | 'blank'>();
  for (const pointer of Object.keys(row.withholding ?? {})) {
    if (!pointer.startsWith('/pages/')) continue;
    const [, ordinal, field, ...path] = pointerTokens(pointer);
    if (field !== 'document' || !path.length) continue;
    const index = Number(ordinal);
    const page = pages[index];
    if (!page || hidden.has(index)) continue;
    if (
      (path[0] === 'root' && path[1] === 'props' && (path[2] === 'appearance' || path[2] === 'panels')) ||
      (path.at(-2) === 'props' && path.at(-1) === 'moreRoute')
    )
      changes.set(pointer, 'omit');
    else if (isCompositionText(platformRegistry, page.document, path)) changes.set(pointer, 'blank');
    else hidden.add(index);
  }

  function visible(index: number) {
    if (!pages[index] || hidden.has(index)) return false;
    const base = `/pages/${index}`;
    return (
      !zoneWithheld(row, `${base}/id`) && !zoneWithheld(row, `${base}/route`) && !zoneWithheld(row, `${base}/document`)
    );
  }

  function byPath(path: string): number {
    const index = zonePageIndex(pages, path);
    if (!visible(index)) return -1;
    const page = pages[index]!;
    if (page.route !== path && zoneWithheld(row, `/pages/${index}/aliases/${page.aliases!.indexOf(path)}`)) return -1;
    return index;
  }

  function redact(value: object, pointer: string) {
    for (const [key, child] of Object.entries(value)) {
      const path = `${pointer}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
      const change = changes.get(path);
      if (change === 'omit') Reflect.deleteProperty(value, key);
      else if (change === 'blank') {
        if (typeof child === 'string') Reflect.set(value, key, '');
        else if (child && typeof child === 'object') {
          for (const locale of Object.keys(child)) Reflect.set(child, locale, '');
        } else throw new TypeError('Invalid localized Zone text');
      } else if (key === 'moreRoute' && typeof child === 'string' && child) {
        const route = pages[byPath(child)]?.route;
        if (route) Reflect.set(value, key, route);
        else Reflect.deleteProperty(value, key);
      } else if (child !== null && typeof child === 'object') redact(child, path);
    }
  }

  function document(index: number): CompositionDocument | undefined {
    if (!visible(index)) return;
    const copy = structuredClone(pages[index]!.document);
    redact(copy, `/pages/${index}/document`);
    return copy;
  }

  function page(target: ZonePageTarget) {
    const index = 'id' in target ? pages.findIndex(({ id }) => id === target.id) : byPath(target.path);
    const copy = document(index);
    if (!copy) throw new ProblemError('not_found');
    const { id, route } = pages[index]!;
    return { id, route, document: copy };
  }

  return { byPath, document, page, shell: () => zoneShell(row, visible) };
}

export function zonePublic(row: ZoneHead): ZonePublic {
  return projectZonePages(row).shell();
}

/** Only the explicitly closed shell crosses the metadata boundary. */
function zoneShell(row: ZoneHead, visible: (index: number) => boolean): ZonePublic {
  const configuration = row.configuration;
  if (!configuration) throw new ProblemError('not_found');
  const labels: ZonePublic['labels'] = { ...configuration.labels };
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    if (zoneWithheld(row, `/labels/${key}`)) delete labels[key];
  }
  const homeIndex = configuration.pages.findIndex((page) => page.route === '');
  const home = configuration.pages[homeIndex];
  const appearance: ZonePublic['appearance'] = {
    ...(visible(homeIndex)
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
    navigation: configuration.pages.filter((_, index) => visible(index)).map((page) => ({ route: page.route })),
  };
}
