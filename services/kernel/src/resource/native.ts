import { readConversationSummaries, readDiscussionSummaries } from '../content/resource-summaries.ts';
import type { ContentReadDependencies } from '../content/reads.ts';
import { realmAwareContentAccess } from './content-access.ts';
import { ProblemError } from '../http/problem-error.ts';
import { createZoneFollowTargetAdapter, type NativeFollowTargetAdapter } from '../library/domain.ts';
import { requireLibraryPresentation } from '../library/domain-binding.ts';
import { pickZoneName, requireZoneResourceRuntime } from '../zones/resource-application.ts';
import { createResourceReader, type ResourceReader } from './reader.ts';

type Dependencies = ContentReadDependencies & Readonly<{ routeKey: Uint8Array }>;

/** The same published Zone and final revision check serve Follow and membership. */
export function createResourceZoneTarget(deps: Dependencies): NativeFollowTargetAdapter {
  return createZoneFollowTargetAdapter(async (actor, id, deadline) => {
    try {
      const { zone } = await requireZoneResourceRuntime(deps).reads.metadata(actor, id, deadline);
      const label = pickZoneName(zone, zone.primaryLanguage ?? '').text;
      return label ? { id: zone.id, revision: zone.revision, visibility: zone.visibility, label } : null;
    } catch (error) {
      if (error instanceof ProblemError && (error.code === 'not_found' || error.code === 'forbidden')) return null;
      throw error;
    }
  });
}

/** HTTP and background operations share the same routed owner readers. Resolve Access only on use. */
export function createNativeResourceReader(
  deps: Dependencies,
  zoneTarget = createResourceZoneTarget(deps),
  content: () => ContentReadDependencies = () => ({ ...deps, access: realmAwareContentAccess(deps.access) }),
): ResourceReader {
  return createResourceReader({
    discussions: (actor, targets, deadline, mode) => readDiscussionSummaries(content(), actor, targets, deadline, mode),
    conversations: (_actor, targets, deadline) => readConversationSummaries(content(), targets, deadline),
    async pages(actor, targets, deadline) {
      const entries = targets.map(({ family, id }) => ({ targetId: id, targetType: family }));
      const { entries: disclosed } = await requireLibraryPresentation().fullView(
        deps,
        actor,
        'FULL',
        { entries },
        // The Follow summary reads the Collection title without walking any members or covers.
        { deadline, follow: true, nativeFollowTargets: [zoneTarget] },
      );
      return disclosed.map(({ target, targetId: id, targetType: family }) => {
        if (!target) return null;
        // Library authorizes both the original and the terminal. Retain the original through a split.
        if (family === 'subject') return 'types' in target ? { family, id, title: target.label?.value ?? null } : null;
        return target.id === id && target.type === family && typeof target.label === 'string'
          ? { family, id, title: target.label }
          : null;
      });
    },
  });
}
