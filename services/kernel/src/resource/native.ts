import { libraryCollectionTarget, nativeTargetFamily } from '@rezics/operations/resource';
import { readConversationSummaries, readDiscussionSummaries } from '../content/resource-summaries.ts';
import type { ContentReadDependencies } from '../content/reads.ts';
import { realmAwareContentAccess } from './content-access.ts';
import { ProblemError } from '../http/problem-error.ts';
import { createZoneFollowTargetAdapter, type NativeFollowTargetAdapter } from '../library/domain.ts';
import { requireLibraryPresentation } from '../library/domain-binding.ts';
import type { Actor } from '../request/access.ts';
import { pickZoneName, requireZoneResourceRuntime } from '../zones/resource-application.ts';
import { createResourceReader, type ResourceReader } from './reader.ts';

type Dependencies = ContentReadDependencies & Readonly<{ routeKey: Uint8Array }>;

/** Direct links also admit private Zones readable by this actor. Follow and membership require publication. */
export async function readResourceZone(deps: Dependencies, actor: Actor, id: string, deadline: number) {
  try {
    const { zone } = await requireZoneResourceRuntime(deps).reads.metadata(actor, id, deadline);
    const label = pickZoneName(zone, zone.primaryLanguage ?? '').text;
    return { id: zone.id, revision: zone.revision, visibility: zone.visibility, label };
  } catch (error) {
    if (error instanceof ProblemError && (error.code === 'not_found' || error.code === 'forbidden')) return null;
    throw error;
  }
}

export function createResourceZoneTarget(deps: Dependencies): NativeFollowTargetAdapter {
  return createZoneFollowTargetAdapter(async (actor, id, deadline) => {
    const zone = await readResourceZone(deps, actor, id, deadline);
    return zone?.label ? zone : null;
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
      const entries = targets.map((target) => ({ targetId: target.id, targetType: nativeTargetFamily(target) }));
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
        if (target.id !== id || target.type !== family || typeof target.label !== 'string') return null;
        return family === 'collection'
          ? { ...libraryCollectionTarget(id), title: target.label }
          : { family, id, title: target.label };
      });
    },
  });
}
