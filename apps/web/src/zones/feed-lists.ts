import { pickZoneName, platformRegistry, walkStructuralContent, type CompositionNode } from '@rezics/composition';
import { pageText } from '../features/pages/reading-values';
import type { ReceivedZonePage } from './receive';
import type { TopicZone } from '../feeds/topic-selection';

/** A feed follows a mounted native node. Neither the Zone's overall membership nor a sibling list
 * can take its place. Geographic lists need their separate geography and map admission. */
export function zoneLists(page: ReceivedZonePage) {
  const lists = new Map<string, { list: CompositionNode; zone: TopicZone }>();
  const route = page.template.key;
  if (page.template.scope !== 'route' || route === null || !page.zone.navigation.some((item) => item.route === route))
    return lists;
  const nodes = [...walkStructuralContent(platformRegistry, page.document.content)];
  const hidden = new Set<string>();
  const groups = new Map<string, string>();
  for (const { type, props } of nodes) {
    if (type === 'Slot' && props.name === 'personal') {
      for (const child of walkStructuralContent(platformRegistry, props.children)) hidden.add(child.props.id);
    }
    if (type === 'ListTabs' && Array.isArray(props.children)) {
      for (const child of props.children) {
        if (child.props.id === props.active) groups.set(child.props.id, props.id);
        else hidden.add(child.props.id);
      }
    }
  }
  for (const list of nodes) {
    const node = list.props.id;
    if (list.type !== 'TypeList' || hidden.has(node) || list.props.geo !== undefined) continue;
    const group = groups.get(node);
    lists.set(node, { list, zone: { id: page.zone.id, route, node, ...(group ? { group } : {}) } });
  }
  return lists;
}

export function zoneListName(page: ReceivedZonePage, list: CompositionNode, locale: string) {
  return [pickZoneName(page.zone, locale).text, pageText(list.props.title, locale).text].filter(Boolean).join(' · ');
}
