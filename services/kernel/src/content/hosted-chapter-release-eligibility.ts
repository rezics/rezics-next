import {
  capturePublicationAuthorityVector,
  lockAndComparePublicationAuthorityHomes,
} from '../database/publication-authority.ts';
import type { AccessClient } from '../request/access.ts';
import type { HostedLanguageSnapshotRow } from './hosted-chapter-languages.ts';
import type { HostedDependencies, OrderedHostedPlacement } from './hosted-chapters-model.ts';
import { hostedTargetKey } from './hosted-chapters-disclosure.ts';
import { observeHostedPublicationActivationTarget } from './hosted-publication-point-eligibility.ts';
import { ContentNotFoundError, readPostMetadata, snapshot } from './reads.ts';
import type { ReleaseKey } from './hosted-chapter-release-store.ts';

export type ReleaseEvidence = (client: AccessClient) => Promise<readonly ReleaseKey[]>;

/** A direct selection may include private references. Record only anonymous or
 * Book-consented selections, without changing direct publication admission. */
export async function prepareHostedChapterReleases(
  deps: HostedDependencies,
  catalogueId: string,
  threadId: string,
  publicationId: string,
  placements: readonly OrderedHostedPlacement[],
  languages: readonly HostedLanguageSnapshotRow[] | null,
  deadline: number,
): Promise<ReleaseEvidence> {
  const targets = [
    ...placements.flatMap((entry) =>
      entry.kind === 'chapter'
        ? [
            {
              occurrenceId: entry.occurrenceId,
              language: '',
              target: entry.target,
              ...(entry.chapterRole === undefined ? {} : { chapterRole: entry.chapterRole }),
            },
          ]
        : [],
    ),
    ...(languages ?? []),
  ];
  const none = async () => [];
  if (!targets.length) return none;
  const context = { actor: { kind: 'anonymous' as const }, deadline };
  const vector = (await snapshot(deps, catalogueId, context, capturePublicationAuthorityVector)).value;
  let opening;
  try {
    opening = (await readPostMetadata(deps, threadId, catalogueId, context)).value;
  } catch (error) {
    if (error instanceof ContentNotFoundError) return none;
    throw error;
  }
  if (opening?.visibility !== 'published' || opening.documentKind !== 'opening') return none;
  const authority = await observeHostedPublicationActivationTarget(
    deps,
    {
      catalogueId,
      activationRevisionId: publicationId,
      occurrenceId: catalogueId,
      catalogueOpening: true,
      target: { threadId, postId: catalogueId, revisionId: opening.revisionId, sha256: opening.sha256 },
    },
    context,
  );
  if (!authority) return none;

  const homes = new Set(authority.homes);
  const eligible = new Map<string, boolean>();
  const keys: ReleaseKey[] = [];
  for (const { occurrenceId, language, target, chapterRole } of targets) {
    const key = hostedTargetKey(target);
    if (!eligible.has(key)) {
      const observation = await observeHostedPublicationActivationTarget(
        deps,
        {
          catalogueId,
          activationRevisionId: publicationId,
          target,
          occurrenceId,
        },
        context,
      );
      eligible.set(key, observation !== null);
      for (const home of observation?.homes ?? []) homes.add(home);
    }
    if (eligible.get(key)) keys.push({ occurrenceId, language, ...(chapterRole === undefined ? {} : { chapterRole }) });
  }
  const observed = vector.filter(({ home }) => homes.has(home));
  return async (client) => ((await lockAndComparePublicationAuthorityHomes(client, observed)).matches ? keys : []);
}
