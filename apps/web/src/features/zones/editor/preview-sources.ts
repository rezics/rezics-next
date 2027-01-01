import { planReads, platformRegistry, walkStructuralContent, type CompositionDocument } from '@rezics/composition';

/** Match the renderer's actual read keys. Siblings can share a read, and inactive nodes have no key. */
export function previewSources(document: CompositionDocument, reads: Record<string, unknown>) {
  const plan = planReads(platformRegistry, document, { subject: null, account: null });
  const sources = [];
  for (const { type, props } of walkStructuralContent(platformRegistry, document.content)) {
    if (
      type !== 'Members' &&
      type !== 'TypeList' &&
      type !== 'BookFeed' &&
      type !== 'BookEditorial' &&
      type !== 'EventTimeline'
    )
      continue;
    const key = plan.nodes[props.id];
    if (!key) continue;
    const read = plan.reads[key];
    if (
      read?.kind !== 'members' &&
      read?.kind !== 'search' &&
      read?.kind !== 'bookFeed' &&
      read?.kind !== 'eventTimeline' &&
      read?.kind !== 'bookEditorial'
    )
      continue;
    const entry = reads[key];
    const available = !!entry && typeof entry === 'object' && 'status' in entry && entry.status === 200;
    sources.push({
      id: props.id,
      title: props.title,
      key,
      available,
      types: Array.isArray(props.types)
        ? props.types.filter((value): value is string => typeof value === 'string')
        : [],
      source: read.kind === 'members' ? read.source : undefined,
      filter: read.kind === 'members' ? read.filter : read.kind === 'search' ? read.body.filter : undefined,
      feed: read.kind === 'bookFeed' ? { order: read.order, source: read.source } : undefined,
      section: read.kind === 'bookEditorial' ? read.section : undefined,
      timeline: read.kind === 'eventTimeline' ? read : undefined,
    });
  }
  return sources;
}
