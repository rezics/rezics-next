import {
  capturePublicationAuthorityVector,
  lockAndComparePublicationAuthorityHomes,
} from '../database/publication-authority.ts';
import type { AccessClient } from '../request/access.ts';
import type { HostedLanguageSnapshotRow } from './hosted-chapter-languages.ts';
import type { HostedDependencies, OrderedHostedPlacement } from './hosted-chapters-model.ts';
import { hostedTargetKey, validateHostedTarget } from './hosted-target.ts';
import {
  hostedPublicationOpeningTarget,
  observeHostedPublicationActivationTarget,
} from './hosted-publication-point-eligibility.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';
import type { ReleaseKey } from './hosted-chapter-release-store.ts';

export type ReleaseEvidence = (client: AccessClient) => Promise<readonly ReleaseKey[]>;

/** Direct publication may select unavailable Post references. A manuscript
 * release requires a public opening and live proof for each selected document. */
export async function prepareHostedChapterReleases(
  deps: HostedDependencies,
  catalogueId: string,
  threadId: string | null,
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
  if (!placements.length && !targets.length) return none;
  for (const { target } of targets) validateHostedTarget(target, catalogueId);
  const original = threadId === null;
  if (!original && targets.some(({ target }) => 'documentId' in target)) throw new ContentNotFoundError();
  if (!original && !targets.length) return none;
  const context = { actor: { kind: 'anonymous' as const }, deadline };
  const {
    value: { vector, opening },
  } = await snapshot(deps, catalogueId, context, async (client) => ({
    vector: await capturePublicationAuthorityVector(client),
    opening: await hostedPublicationOpeningTarget(client, catalogueId, threadId),
  }));
  if (!opening) {
    if (original) throw new ContentNotFoundError();
    return none;
  }
  const authority = await observeHostedPublicationActivationTarget(
    deps,
    {
      catalogueId,
      activationRevisionId: publicationId,
      occurrenceId: catalogueId,
      catalogueOpening: true,
      target: opening,
    },
    context,
  );
  if (!authority) {
    if (original) throw new ContentNotFoundError();
    return none;
  }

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
      if (!observation && 'documentId' in target) throw new ContentNotFoundError();
      eligible.set(key, observation !== null);
      for (const home of observation?.homes ?? []) homes.add(home);
    }
    if (eligible.get(key)) keys.push({ occurrenceId, language, ...(chapterRole === undefined ? {} : { chapterRole }) });
  }
  const observed = vector.filter(({ home }) => homes.has(home));
  return async (client) => {
    if ((await lockAndComparePublicationAuthorityHomes(client, observed)).matches) {
      if (
        !original ||
        (await hostedPublicationOpeningTarget(client, catalogueId, null))?.revisionId === opening.revisionId
      )
        return keys;
    }
    if (original) throw new ContentNotFoundError();
    return [];
  };
}
