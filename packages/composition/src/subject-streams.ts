// SPDX-License-Identifier: Apache-2.0
import { MAX_PAGE_READS, projectCreditDirectory, singleCreditStream, walkNodes } from './reads.ts';
import { relatedWorkDirectory } from './related-works.ts';
import { platformRegistry, type CompositionDocument, type PageContext } from './registry.ts';

export type SubjectStream = {
  node: string;
  property: string;
  direction: 'forward' | 'inverse';
};
export type SubjectStreams = { entries: SubjectStream[]; selected?: string };

/** A configured role can be selected even when its first disclosed credit falls outside the preview. */
export function projectSubjectStreams(
  template: CompositionDocument,
  context: PageContext,
  subject: { statements?: unknown; relationCounts?: unknown } | undefined,
  properties: readonly string[] | undefined,
) {
  const continued = context.continuation?.node;
  const document = projectCreditDirectory(template, subject, context.stream ?? continued);
  const active = subjectStreams(document, context);
  const streams = selectSubjectStream(
    active,
    context.stream,
    continued,
    subject?.relationCounts as Record<string, number> | undefined,
    singleCreditStream(document),
    relatedWorkDirectory(document),
  );
  if (document === template || !properties?.length) return { document, streams };

  // These addresses describe the template and Type only. No extra role is read or counted.
  const configured = new Set(properties);
  const displayed = new Set(active.map(({ node }) => node));
  const entries = subjectStreams(template, context).filter(
    ({ node, property }) => displayed.has(node) || configured.has(property),
  );
  return { document, streams: entries.length ? { ...streams, entries } : undefined };
}

/** The immutable composition declares destinations; no discovery or per-row hydration is needed. */
export function subjectStreams(document: CompositionDocument, context: PageContext): SubjectStream[] {
  // Discover declared roles before the planner selects a single executable credit stream.
  const components = new Map(platformRegistry.components.map((component) => [component.type, component]));
  const entries: SubjectStream[] = [];
  for (const node of walkNodes(platformRegistry, document)) {
    if (node.props.paged !== true) continue;
    const read = components.get(node.type)?.read?.(node.props, context);
    if (read?.kind === 'links' || read?.kind === 'relations')
      entries.push({
        node: node.props.id,
        property: read.property,
        direction: read.kind === 'links' ? 'inverse' : 'forward',
      });
  }
  return entries;
}

/** Large role directories execute one window; an explicit selection always executes exactly that window. */
export function selectSubjectStream(
  entries: SubjectStream[],
  requested: string | undefined,
  continued: string | undefined,
  counts?: Record<string, number>,
  singleWindow = false,
  directory?: string,
): SubjectStreams | undefined {
  if (entries.length === 0) return;
  if (directory && (!requested || requested === directory) && (!continued || continued === directory))
    return { entries };
  // Leave room for the Subject probe, current Context, documents and action advice.
  const first = entries.find((entry) => entry.direction === 'forward' && (counts?.[entry.property] ?? 0) > 0);
  const selected =
    requested ??
    continued ??
    (singleWindow || entries.length > MAX_PAGE_READS - 4 ? (first ?? entries[0])!.node : undefined);
  return { entries, ...(selected ? { selected } : {}) };
}
