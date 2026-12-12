// SPDX-License-Identifier: Apache-2.0
import { walkStructuralContent, type PageReadPlan } from './reads.ts';
import { platformRegistry, type CompositionNode } from './registry.ts';

/** The first displayed TypeList with a unit owns the Hero count. A missing total cannot promote a different list. */
export function zoneStatisticSource(nodes: readonly CompositionNode[], plan: PageReadPlan) {
  const hidden = new Set<string>();
  for (const node of nodes) {
    const { type, props } = node;
    if (type === 'Slot' && props.name === 'personal') {
      for (const child of walkStructuralContent(platformRegistry, props.children)) hidden.add(child.props.id);
    }
    if (type !== 'TypeList' || hidden.has(props.id) || !Object.hasOwn(plan.nodes, props.id)) continue;
    const label = props.statisticLabel;
    const values = label && typeof label === 'object' ? Object.values(label) : [label];
    if (!values.some((text) => typeof text === 'string' && text.trim())) continue;
    const key = plan.nodes[props.id]!;
    if (plan.reads[key]?.kind !== 'search') continue;
    const section = nodes.find(
      ({ type, props }) =>
        type === 'Section' &&
        Array.isArray(props.children) &&
        props.children.length === 1 &&
        props.children[0] === node,
    );
    return { node, key, section };
  }
}
