import { isZoneRoute, platformRegistry, walkStructuralContent, type ZonePage } from '@rezics/composition';
import { pageText } from '../../pages/reading-values';
import { readingSections, zoneReadingLayout } from '../../../zones/reading-layout';
import { validZoneFocus } from '../../../zones/visit';
import type { ZoneConfigurationResponse } from './model';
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

function pageIndex(page: ZonePage, locale: string) {
  const layout = zoneReadingLayout(page.document);
  const headings = readingSections(layout, locale);
  const anchors = new Map<string, (typeof headings)[number]>();
  for (const heading of headings) {
    anchors.set('#' + heading.id, heading);
    if (validZoneFocus(heading.node)) anchors.set('?focus=' + heading.node, heading);
  }
  const proseOnly = [...layout.nodes.values()].every((node) => prose.has(node.type));
  return { page, layout, headings, anchors, proseOnly };
}

function anchorState(suffix: string, target: ReturnType<typeof pageIndex>) {
  if (!suffix || target.anchors.has(suffix)) return;
  if (/^#(?:section|zone-heading)-[a-zA-Z0-9_-]+$/.test(suffix)) return 'heading';
  // Other focus locators can target a list, row or subject selected only at read time.
  if (/^\?focus=[a-zA-Z0-9_-]+$/.test(suffix) && target.proseOnly) return 'heading';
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
            : index < 0 && (!target.page.route || target.page === source)
              ? 'section'
              : anchorState(suffix, target);
      return {
        source,
        block,
        index,
        label: pageText(label, locale),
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
  return { links, issues, choices };
}

export type GuideReview = ReturnType<typeof reviewGuide>;
export type GuideLink = GuideReview['links'][number];

/** Apply exactly one occurrence to a new document. Never edit other uses of the same URL or label. */
export function retargetLink(zoneId: string, link: GuideLink, route: string, suffix: string) {
  const page = structuredClone(link.source);
  for (const entry of localLinks(zoneId, walkStructuralContent(platformRegistry, page.document.content))) {
    if (
      entry.block === link.block &&
      entry.index === link.index &&
      entry.path === link.path &&
      entry.suffix === link.suffix
    ) {
      entry.replace(route, suffix);
      return page;
    }
  }
}
