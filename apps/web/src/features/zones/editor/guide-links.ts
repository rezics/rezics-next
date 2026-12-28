import {
  isZoneRoute,
  PLAIN_TEXT,
  platformRegistry,
  walkStructuralContent,
  type ZonePage,
  type CompositionDocument,
} from '@rezics/composition';
import { zoneHeadline } from '../../../zones/zone-title';
import { isRecord, pageText } from '../../pages/reading-values';
import { readingSections, zoneReadingLayout } from '../../../zones/reading-layout';
import { validZoneFocus } from '../../../zones/visit';
import type { ReceivedZonePage } from '../../../zones/receive';
import type { ZonePublic } from '../../../zones/appearance';
import type { EditorState, ZoneConfigurationResponse } from './model';
import { localLinks, pathChanges } from './page-paths';

const prose = new Set(['Heading', 'Text', 'Section', 'LinkGrid', 'Stack', 'Columns', 'Slot']);

/** Include structured guides without turning an all-pages check into a batch of catalogue reads. */
export function canCheckGuide({ zone, configuration, mounts }: ZoneConfigurationResponse) {
  return (
    zone.visibility !== 'private' &&
    configuration.pages.length > 1 &&
    !mounts.length &&
    !configuration.scope.length &&
    configuration.pages.every(({ document }) => {
      for (const node of walkStructuralContent(platformRegistry, document.content))
        if (!prose.has(node.type)) return false;
      return true;
    })
  );
}

function headingIndex(document: CompositionDocument, locale: string) {
  const layout = zoneReadingLayout(document);
  const headings = readingSections(layout, locale);
  const anchors = new Map<string, (typeof headings)[number]>();
  for (const heading of headings) {
    anchors.set('#' + heading.id, heading);
    if (validZoneFocus(heading.node)) anchors.set('?focus=' + heading.node, heading);
  }
  const proseOnly = [...layout.nodes.values()].every((node) => prose.has(node.type));
  return { layout, headings, anchors, proseOnly };
}

function pageIndex(page: ZonePage, locale: string) {
  return { page, title: zoneHeadline(page.document, locale), ...headingIndex(page.document, locale) };
}

const headingSuffix = /^#(?:section|zone-heading)-[a-zA-Z0-9_-]{1,64}$/;
const focusSuffix = /^\?focus=[a-zA-Z0-9_-]{1,64}$/;

function sourceKey({ block, index, path, suffix }: Pick<GuideLink, 'block' | 'index' | 'path' | 'suffix'>) {
  return JSON.stringify([block, index, path, suffix]);
}

export const labelLimit = 60;
export function validLinkText(text: string) {
  return !!text.trim() && Array.from(text).length <= labelLimit && PLAIN_TEXT.test(text);
}

function wording(page: ReceivedZonePage, locale: string) {
  const { layout, anchors, proseOnly } = headingIndex(page.document, locale);
  if (!proseOnly) return;
  const title = zoneHeadline(page.document, locale);
  const words = new Map<string, string>();
  words.set('', JSON.stringify([title?.text, title?.lang]));
  for (const [key, heading] of anchors) words.set(key, JSON.stringify([heading.text, heading.lang]));
  if (page.alias === undefined) {
    for (const link of localLinks(page.zone.id, layout.nodes.values())) {
      if (
        !isZoneRoute(link.path) ||
        (!pageTop(link.suffix) && !headingSuffix.test(link.suffix) && !focusSuffix.test(link.suffix))
      )
        continue;
      const { text, lang } = pageText(link.label, locale);
      words.set(sourceKey(link), JSON.stringify([text, lang]));
    }
  }
  return words;
}

/** Compare each reader's wording for the same occurrence, never the label against the destination.
 * No guest strings, arbitrary query or external URL leave the preview boundary. */
export function guestLocators(page: ReceivedZonePage, owner: ReceivedZonePage | undefined, locale: string) {
  const guest = wording(page, locale);
  if (!guest) return;
  const preview = owner && wording(owner, locale);
  return Array.from(guest, ([key, value]): [string, boolean] => [key, preview?.get(key) === value]);
}

export function pageTop(suffix: string) {
  return !suffix || suffix === '#';
}

export function sameGuideHead(a: ZonePublic, b: ZonePublic) {
  return (
    a.id === b.id &&
    a.revision === b.revision &&
    a.visibility === b.visibility &&
    a.navigation.length === b.navigation.length &&
    a.navigation.every(({ route }, i) => route === b.navigation[i]?.route)
  );
}

/** Only configured aliases actually used by visible local grids warrant another reader operation. */
export function guidePaths({ zone, configuration }: ZoneConfigurationResponse) {
  const visible = new Set(zone.navigation.map(({ route }) => route));
  const paths = configuration.pages.map((page) => ({ page, path: page.route, admitted: visible.has(page.route) }));
  const used = new Set<string>();
  for (const { page, admitted } of paths) {
    if (!admitted) continue;
    const layout = zoneReadingLayout(page.document);
    for (const link of localLinks(zone.id, layout.nodes.values())) {
      if (link.index >= 0) used.add(link.path);
    }
  }
  for (const page of configuration.pages) {
    if (!visible.has(page.route)) continue;
    for (const path of page.aliases ?? []) {
      if (used.delete(path) && isZoneRoute(path) && !visible.has(path)) paths.push({ page, path, admitted: true });
    }
  }
  return paths;
}

function anchorState(suffix: string, target: ReturnType<typeof pageIndex>) {
  if (pageTop(suffix) || target.anchors.has(suffix)) return;
  if (headingSuffix.test(suffix)) return 'heading';
  // Other focus locators can target a list, row or subject selected only at read time.
  if (focusSuffix.test(suffix) && target.proseOnly) return 'heading';
  return 'unchecked';
}

/** Project the same one-step path substitutions as Save, without modifying the author's draft. */
export function reviewGuide(saved: ZoneConfigurationResponse, pages: ZonePage[], locale: string) {
  const changes = pathChanges(saved, pages);
  const navigation = new Set(saved.zone.navigation.map((item) => item.route));
  const index = pages.map((page) => pageIndex(page, locale));
  const paths = new Map<string, (typeof index)[number] | null>();
  const excluded = new Set<string>();
  for (const entry of index) {
    const { id, route, aliases } = entry.page;
    const previous = saved.configuration.pages.find((page) => page.id === id);
    if (previous && !navigation.has(previous.route)) excluded.add(id);
    for (const path of [route, ...(aliases ?? [])]) paths.set(path, paths.has(path) ? null : entry);
  }
  const choices = index.filter(
    ({ page }) =>
      paths.get(page.route)?.page === page &&
      isZoneRoute(page.route) &&
      !changes.has(page.route) &&
      !excluded.has(page.id),
  );
  const labels = new Map<string, number>();
  const links = index.flatMap(({ page: source, layout }) =>
    Array.from(localLinks(saved.zone.id, layout.nodes.values()), ({ block, index, label, path, suffix }) => {
      const rewrite = changes.get(path);
      const destination = rewrite ?? path;
      const target = paths.get(destination);
      const issue =
        !target || !isZoneRoute(destination)
          ? 'missing'
          : excluded.has(target.page.id) || excluded.has(source.id)
            ? 'hidden'
            : index < 0 && (!target.page.route || target.page === source || destination !== target.page.route)
              ? 'section'
              : anchorState(suffix, target);
      const visible = pageText(label, locale);
      const language = isRecord(label)
        ? (visible.lang ?? (Object.hasOwn(label, locale) ? locale : Object.keys(label)[0]))
        : undefined;
      const name = visible.text.trim().normalize().replace(/\s+/g, ' ').toLocaleLowerCase(locale);
      if (index >= 0 && name) labels.set(name, (labels.get(name) ?? 0) + 1);
      return {
        source,
        block,
        index,
        label: visible,
        language,
        name,
        title: target?.title,
        path,
        suffix,
        rewrite,
        target: target?.page,
        heading: issue ? undefined : target?.anchors.get(suffix),
        issue,
        alias: !!target && rewrite === undefined && target.page.route !== path,
      };
    }),
  );
  const issues = links.filter((link) => link.issue && link.issue !== 'unchecked');
  return { links, issues, choices, labels, pages };
}

export type GuideReview = ReturnType<typeof reviewGuide>;
export type GuideLink = GuideReview['links'][number];

export function guestDestination(link: GuideLink, checks: EditorState['guideChecks']) {
  if (!checks || !link.target || link.issue === 'hidden' || link.issue === 'section' || link.issue === 'missing')
    return;
  const result = checks.paths.get(link.path);
  if (!result || result.status !== 'open') return result?.status;
  if (!result.locators || link.issue === 'unchecked') return 'unconfirmed';
  if (!pageTop(link.suffix) && !result.locators.has(link.suffix)) return 'heading';
  const source = checks.paths.get(link.source.route);
  if (!source) return;
  if (source.status !== 'open' || !source.locators) return 'unconfirmed';
  return source.locators.has(sourceKey(link)) ? 'open' : 'source';
}

export function guestWording(link: GuideLink, checks: NonNullable<EditorState['guideChecks']>) {
  return (
    checks.paths.get(link.source.route)?.locators?.get(sourceKey(link)) &&
    checks.paths.get(link.path)?.locators?.get(pageTop(link.suffix) ? '' : link.suffix)
  );
}

/** Apply exactly one occurrence to a new document. Never edit other uses of the same URL or label. */
export function retargetLink(zoneId: string, link: GuideLink, route: string, suffix: string, text?: string) {
  const page = structuredClone(link.source);
  for (const entry of localLinks(zoneId, walkStructuralContent(platformRegistry, page.document.content))) {
    if (
      entry.block === link.block &&
      entry.index === link.index &&
      entry.path === link.path &&
      entry.suffix === link.suffix
    ) {
      if (text !== undefined && text !== link.label.text) {
        if (!entry.rename || !validLinkText(text)) return;
        entry.rename(text, link.language);
      }
      if (route !== link.path || suffix !== link.suffix) entry.replace(route, suffix);
      return page;
    }
  }
}
