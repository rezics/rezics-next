import {
  ZONE_LEFT_PANELS,
  ZONE_RIGHT_PANELS,
  isListTab,
  type CompositionDocument,
  type CompositionNode,
} from '@rezics/composition';
import { pageText } from '../features/pages/reading-values';
import { listTabHref, type ZoneVisit } from './visit';
import type { ZoneRailGroup } from './zone-sidebar';

export type ZonePanels = {
  left?: (typeof ZONE_LEFT_PANELS)[number];
  right?: (typeof ZONE_RIGHT_PANELS)[number];
};

export function pagePanels(document: CompositionDocument): ZonePanels {
  const value = document.root.props.panels;
  if (!value || typeof value !== 'object') return {};
  const left = ZONE_LEFT_PANELS.find((key) => 'left' in value && key === value.left);
  const right = ZONE_RIGHT_PANELS.find((key) => 'right' in value && key === value.right);
  return { ...(left && { left }), ...(right && { right }) };
}

/** A tab continues to use its native list selection, not a page for each category. */
export function listGroups(
  nodes: ReadonlyMap<string, CompositionNode>,
  readable: ReadonlySet<string>,
  visit: ZoneVisit,
): ZoneRailGroup[] {
  const groups: ZoneRailGroup[] = [];
  for (const { type, props } of nodes.values()) {
    if (
      type !== 'ListTabs' ||
      !Array.isArray(props.children) ||
      typeof props.active !== 'string' ||
      !readable.has(props.active)
    )
      continue;
    const active = props.active;
    const items = props.children.filter(isListTab).flatMap(({ props: { id, title } }) => {
      const { text, lang } = pageText(title, visit.locale);
      return text.trim()
        ? [{ id, label: text, lang, current: id === active, href: listTabHref(visit, props.id, active, id) }]
        : [];
    });
    if (items.length) groups.push({ id: props.id, label: pageText(props.title, visit.locale).text, items });
  }
  return groups;
}
