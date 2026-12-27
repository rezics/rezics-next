import {
  platformRegistry,
  isListTab,
  walkStructuralContent,
  type CompositionNode,
  type CompositionDocument,
} from '@rezics/composition';
import { pageText } from '../features/pages/reading-values';

/** Build the shared reader and its index from the same visible nodes. A list switch has no subject type. */
export function zoneReadingLayout(document: CompositionDocument) {
  const nodes = new Map<string, CompositionNode>();
  const activeLists = new Set<string>();
  const omitted = new Set<string>();
  for (const node of walkStructuralContent(platformRegistry, document.content)) {
    const { type, props } = node;
    if (omitted.has(props.id)) continue;
    // The shared layout drops the personal slot on Zone routes.
    if (type === 'Slot' && props.name === 'personal') {
      for (const child of walkStructuralContent(platformRegistry, props.children)) omitted.add(child.props.id);
      continue;
    }
    if (type === 'ListTabs' && Array.isArray(props.children)) {
      for (const child of props.children.filter(isListTab)) {
        if (child.props.id === props.active) activeLists.add(child.props.id);
        else omitted.add(child.props.id);
      }
    }
    nodes.set(props.id, node);
  }
  return { nodes, activeLists };
}

export function readingSections(layout: ReturnType<typeof zoneReadingLayout>, locale: string) {
  const sections = [];
  for (const { type, props } of layout.nodes.values()) {
    if (type !== 'Section' && !(type === 'Heading' && props.level === 2)) continue;
    const title = pageText(type === 'Section' ? props.title : props.text, locale);
    if (!title.text.trim()) continue;
    sections.push({
      anchor: true,
      node: props.id,
      id: `${type === 'Section' ? 'section' : 'zone-heading'}-${props.id}`,
      ...title,
    });
  }
  return sections;
}
