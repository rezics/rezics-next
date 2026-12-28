import type { KernelClient } from '@rezics/client';
import { boardCommunitySource } from '../../threads/board-community-source';
import type { SubjectPublicationScope } from '../../threads/publication-scope';
import { isRecord } from './shared';
import { composedCommunityRegion } from './subject-community';

/** Creation requires the entire admitted native window, even when the composer only needs its entry. */
export async function readSubjectPublicationEntry(
  client: KernelClient,
  authorization: string,
  { subjectId, placeId, kind }: SubjectPublicationScope & { kind: 'discussion' | 'review' },
) {
  const source = await client.subjects({ id: subjectId }).threads.get({
    query: { place: placeId, kind, limit: '1' },
    headers: { authorization },
  });
  const evidence: unknown = source.data?.entry;
  const region = composedCommunityRegion(
    { status: source.status, body: source.data },
    { kind: 'subjectThreads', id: subjectId, place: placeId, threadKind: kind, limit: 1 },
    true,
  );
  if (
    region.state !== 'ready' ||
    region.entry?.state !== 'current' ||
    region.entry.action !== 'allowed' ||
    !isRecord(evidence)
  )
    return null;
  const place = region.context.place;
  const realmId = place.kind === 'realm' ? place.id : null;
  const presentation = region.entry.policy;
  const sourcePresentation = evidence.policy;
  if (!presentation || !isRecord(sourcePresentation)) return null;
  const sourceCommunity = { realmId, community: sourcePresentation.community };
  const community = boardCommunitySource(sourceCommunity);
  return {
    context: region.context,
    title: presentation.title,
    community: place.kind === 'realm' && community?.state === 'available' ? community.value : null,
  };
}
