import type { SubjectRead } from '@rezics/client';
import {
  planReads,
  platformRegistry,
  projectCreditDirectory,
  selectSubjectStream,
  singleCreditStream,
  relatedWorkDirectory,
  subjectStreams,
  type CompositionDocument,
  type PageContext,
  type View,
} from '@rezics/composition';
import type { Release, ReleasedRelationDirectionResult } from '@rezics/definitions';
import { createReleasedRelationDirectionResolver } from '@rezics/definitions/contract';

/** Use the same visible credit properties, directed roles and per-node selection on each routed showcase. */
export function createShowcaseSubjectPlan(release: Release, digest: string) {
  const resolver = createReleasedRelationDirectionResolver(release, digest);
  return (
    item: SubjectRead['subject'],
    view: View,
    template: CompositionDocument,
    context: PageContext,
    stream?: string,
  ) => {
    const requested = stream ?? context.continuation?.node;
    const document = projectCreditDirectory(template, item, requested);
    const streams =
      view === 'overview'
        ? undefined
        : selectSubjectStream(
            subjectStreams(document, context),
            stream,
            context.continuation?.node,
            item.relationCounts,
            singleCreditStream(document),
            relatedWorkDirectory(document),
          );
    const selectedNode = streams?.selected ?? context.continuation?.node;
    const plan = planReads(platformRegistry, document, { ...context, stream: selectedNode });
    const directions: ReleasedRelationDirectionResult[] = [];
    const seen = new Set<string>();
    const addDirection = (property: string, direction: 'forward' | 'inverse') => {
      const key = `${property}:${direction}`;
      if (seen.has(key)) return;
      seen.add(key);
      directions.push(resolver.resolve(item.type, property, direction));
    };
    for (const property of release.types[item.type]!.properties)
      if (release.properties[property]?.relation) addDirection(property, 'forward');
    for (const read of Object.values(plan.reads)) {
      if (read.kind !== 'links' && read.kind !== 'relations') continue;
      addDirection(read.property, read.kind === 'links' ? 'inverse' : 'forward');
    }
    return {
      document,
      plan,
      directions,
      streams,
      selected: selectedNode === undefined ? undefined : plan.nodes[selectedNode],
    };
  };
}
