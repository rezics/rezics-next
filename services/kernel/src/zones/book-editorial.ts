import { selectBookEditorial, type BookEditorialRead } from '@rezics/composition';
import { authoritativeTimeValue } from '../command/command.ts';
import { requireHostedReadingPort } from '../library/hosted-reading-bind.ts';
import { routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { readSubjectSummaryObservation, type SubjectSummary } from '../semantic/summaries.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { zoneCollectionReads, type ZoneCollectionReads } from './collection-port.ts';
import { createZoneMembership, zoneUnavailable, type ZoneSourceDependencies } from './membership.ts';

type EditorialInput = Pick<
  Parameters<typeof createZoneMembership>[1],
  'actor' | 'at' | 'deadline' | 'sources' | 'work' | 'filter'
> & { descriptor: BookEditorialRead; languages?: readonly string[] | undefined };

type EditorialEntry = BookEditorialRead['entries'][number];
type CollectionPreview = {
  id: string;
  title: string;
  description: string | null;
  occurrences: { occurrenceId: string; workId: string; note: string | null; summary: SubjectSummary }[];
};

async function readCollection(reads: ZoneCollectionReads, { actor, deadline, descriptor }: EditorialInput, id: string) {
  try {
    const parent = await reads.readCollection(actor, id, deadline);
    if (parent.membershipKind !== 'curated' || parent.title == null) return null;
    // A featured link needs only the parent. The themed preview keeps the first six native positions.
    const members =
      descriptor.section === 'themed' ? (await reads.listMembers(actor, id, { limit: 6 }, deadline)).members : [];
    return { id, title: parent.title, description: parent.description ?? null, revision: parent.revision, members };
  } catch (error) {
    if (reads.isConcealed(error)) return null;
    throw error;
  }
}

async function readChapter(
  { actor, deadline, languages }: EditorialInput,
  subjectId: string,
  catalogueId: string,
  occurrenceId: string,
) {
  const content = requireHostedReadingPort();
  if (!content.readCurrentChapter) return zoneUnavailable();
  const chapter = await content.readCurrentChapter(
    actor,
    { subjectId, catalogueId, occurrenceId, ...(languages ? { languages } : {}) },
    deadline,
  );
  if (!chapter || chapter.occurrenceId !== occurrenceId) return null;
  const { postId, revisionId, sha256 } = chapter.target;
  return {
    title: chapter.title,
    address: {
      kind: 'chapter' as const,
      publication: {
        id: catalogueId,
        structureRevisionId: chapter.structureRevisionId,
        releaseRevisionId: chapter.publicationRevisionId,
      },
      selection: {
        occurrenceId,
        body: { postId, revisionId, sha256 },
        ...(chapter.bodyLanguage ? { bodyLanguage: chapter.bodyLanguage } : {}),
      },
    },
  };
}

type ApprovedEntry = EditorialEntry & {
  summary?: SubjectSummary;
  collection?: CollectionPreview;
} & Partial<NonNullable<Awaited<ReturnType<typeof readChapter>>>>;

/** Project only authorized choices. Retained configuration and prior page results never supply authority. */
export async function readBookEditorial(
  dependencies: ZoneSourceDependencies & { tokens: KeyRing },
  input: EditorialInput,
): Promise<{ entries: ApprovedEntry[] }> {
  const { actor, deadline, descriptor, languages, ...base } = input;
  const selected = selectBookEditorial(descriptor, new Date(authoritativeTimeValue(base.at))).filter(
    (entry) =>
      entry.id &&
      [entry.workId, entry.collectionId, entry.chapterId, entry.catalogueId].every(
        (id) => id === undefined || routeOf(id) !== null,
      ),
  );
  if (!selected.length) return { entries: [] };

  const reads = zoneCollectionReads(dependencies);
  const collections = new Map<string, NonNullable<Awaited<ReturnType<typeof readCollection>>>>();
  const originals = new Set<string>();
  for (const entry of selected) {
    if (entry.collectionId && !collections.has(entry.collectionId)) {
      const collection = await readCollection(reads, input, entry.collectionId);
      if (!collection) continue;
      collections.set(collection.id, collection);
      for (const member of collection.members) originals.add(member.subjectId);
    }
    if (entry.workId) originals.add(entry.workId);
  }

  // Resolve both ends of redirects. Deduplicate only the disclosure work, never list occurrences.
  const context = { ...dependencies, actor, deadline };
  const subjects = originals.size ? await readCurrentSubjectSummaries(context, [...originals]) : undefined;
  const ids = new Set<string>();
  for (const summary of subjects?.summaries.values() ?? []) if (summary?.type === 'schema:Book') ids.add(summary.id);
  const works = new Map<string, SubjectSummary>();
  let revalidate: (() => Promise<void>) | undefined;
  if (ids.size) {
    base.work.select(`bookEditorial:${descriptor.section}`, 'id', ids.size);
    const membership = await createZoneMembership(dependencies, { ...base, actor, deadline });
    const admitted: string[] = [];
    for (const id of ids) {
      const verdict = await membership.contains(id);
      if (verdict.value === 'not_proven') return zoneUnavailable();
      if (verdict.value) admitted.push(id);
    }
    const observation = await readSubjectSummaryObservation(context, admitted, {
      ...(languages ? { languages } : {}),
      displayFallback: true,
    });
    for (const id of admitted) {
      const summary = observation.summaries.get(id);
      if (summary?.id === id && summary.type === 'schema:Book') works.set(id, summary);
    }
    revalidate = async () => {
      // Owner reads can cross a source withdrawal or a change in cover disclosure.
      for (const id of works.keys()) if ((await membership.contains(id)).value !== true) return zoneUnavailable();
      if (!(await observation.current())) return zoneUnavailable();
    };
  }
  function disclosed(original: string) {
    const summary = subjects?.summaries.get(original);
    return summary && works.get(summary.id);
  }

  const previews = new Map<string, CollectionPreview>();
  for (const { id, title, description, revision, members } of collections.values()) {
    try {
      // A membership, order or note edit advances the same parent revision.
      if ((await reads.readCollection(actor, id, deadline)).revision !== revision) return zoneUnavailable();
    } catch (error) {
      if (reads.isConcealed(error)) continue;
      throw error;
    }
    const occurrences = members.flatMap((member) => {
      const summary = disclosed(member.subjectId);
      return summary ? [{ occurrenceId: member.id, workId: summary.id, note: member.note, summary }] : [];
    });
    previews.set(id, { id, title, description, occurrences });
  }

  const entries: ApprovedEntry[] = [];
  for (const entry of selected) {
    const collection = entry.collectionId && previews.get(entry.collectionId);
    if (entry.collectionId !== undefined && !collection) continue;
    if (descriptor.section === 'themed') {
      if (collection) entries.push({ ...entry, collection });
      continue;
    }
    const summary = entry.workId && disclosed(entry.workId);
    if (!summary) continue;
    const work = { ...entry, workId: summary.id, summary };
    if (entry.chapterId !== undefined || entry.catalogueId !== undefined) {
      if (!entry.chapterId || !entry.catalogueId) continue;
      const chapter = await readChapter(input, summary.id, entry.catalogueId, entry.chapterId);
      if (chapter) entries.push({ ...work, ...chapter });
    } else entries.push(collection ? { ...work, collection } : work);
  }
  await subjects?.verify();
  await revalidate?.();
  return { entries };
}
