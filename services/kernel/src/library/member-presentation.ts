import { isCatalogueTarget, type CollectionMembership, type CollectionTarget } from '@rezics/operations/resource';
import { discloseDestinations } from './collection-destinations.ts';
import type { Actor } from '../request/access.ts';
import type { CopyWorkListFact } from '../semantic/index.ts';
import type { SubjectSummary } from '../semantic/summaries.ts';
import { attachCollectionListFacts, type CollectionListFactsDependencies } from './collection-list-facts.ts';
import { memberResources, memberTarget, readableMemberTargets, type MemberDependencies } from './member-target.ts';

type Occurrence = {
  id: string;
  addedAt: string | null;
  note: string | null;
  destination?: unknown;
  readingChoice?: string | null;
} & ({ targetFamily: string; targetId: string } | { target: CollectionTarget });

function occurrence(row: Occurrence): CollectionMembership & { target: CollectionTarget } {
  if (row.addedAt === null) throw new Error('A live Collection member must retain its added time');
  const target = 'target' in row ? row.target : memberTarget(row);
  return {
    id: row.id,
    target,
    subjectId: isCatalogueTarget(target) ? target.id : null,
    note: row.note,
    ...(row.readingChoice === 'skip' || row.readingChoice === 'done' ? { readingChoice: row.readingChoice } : {}),
    addedAt: new Date(row.addedAt).toISOString(),
  };
}

export type PresentedMember = CollectionMembership & {
  subject?: SubjectSummary;
  facts?: Record<string, CopyWorkListFact[]>;
};

/** An unavailable placement and its caption are only for the curator managing their own list. */
export function canManageUnavailable(viewer: Actor, curatorAccountId: string | null) {
  return (
    viewer.kind === 'account' &&
    viewer.accountId === curatorAccountId &&
    (viewer.requestedBy === null || viewer.requestedBy === viewer.accountId) &&
    viewer.scopes.includes('collection:update')
  );
}

/** The raw prefix determines the cursor. Missing targets never shift an adjacent note to another occurrence. */
export async function discloseOccurrences(
  deps: MemberDependencies & { routeKey?: Uint8Array },
  viewer: Actor,
  rows: readonly Occurrence[],
  deadline: number,
  manage = false,
  full?: Pick<CollectionListFactsDependencies, 'routeKey'> & {
    languages?: readonly string[];
    destinationReader?: Actor;
    revalidate: () => Promise<void>;
  },
  languages = full?.languages,
): Promise<PresentedMember[]> {
  if (rows.length > 100) throw new RangeError('Collection disclosure accepts at most 100 occurrences');
  const members = rows.map(occurrence);
  const destinations = await discloseDestinations(
    deps,
    viewer,
    rows.map((row, index) => ({ id: row.id, subjectId: members[index]!.subjectId, destination: row.destination })),
    deadline,
    languages,
    full?.destinationReader,
  );
  for (const member of members) {
    const location = destinations.get(member.id);
    if (location) member.destination = location;
  }
  const subjects = members.flatMap((member) =>
    member.subjectId === null ? [] : [{ ...member, subjectId: member.subjectId }],
  );
  const others = members.filter((member) => !isCatalogueTarget(member.target));
  const shown = new Map<string, PresentedMember>();
  const resources = await memberResources(
    deps,
    viewer,
    others.map((member) => member.target),
    deadline,
    manage ? 'owner' : 'public',
  );
  if (subjects.length && full) {
    const presented = await attachCollectionListFacts(
      { ...deps, routeKey: full.routeKey, actor: viewer, deadline },
      subjects,
      {
        ...(full.languages ? { languages: full.languages } : {}),
        revalidate: full.revalidate,
      },
    );
    for (const member of presented) shown.set(member.id, member);
  } else if (subjects.length) {
    const visible = await readableMemberTargets(
      deps,
      viewer,
      subjects.map((member) => member.target),
      deadline,
    );
    subjects.forEach((member, index) => {
      if (visible[index]) shown.set(member.id, member);
    });
  }
  if (!subjects.length && full) await full.revalidate();
  others.forEach((member, index) => {
    const resource = resources[index];
    if (resource) shown.set(member.id, { ...member, resource });
  });
  return members.flatMap<PresentedMember>((member) => {
    const visible = shown.get(member.id);
    if (visible) return [visible];
    if (!manage) return [];
    const { destination, ...privateMember } = member;
    return [
      {
        ...privateMember,
        target: null,
        subjectId: null,
        resource: null,
        ...(destination ? { destination: { state: 'unavailable' as const } } : {}),
      },
    ];
  });
}
