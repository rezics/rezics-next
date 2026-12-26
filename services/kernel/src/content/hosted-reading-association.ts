import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { HostedDependencies } from './hosted-chapters-model.ts';
import type { HostedSubjectCatalogueRow } from './hosted-catalogue-subject-model.ts';
import type { ReadContext } from './model.ts';
import { prepareHostedPostOpening } from './hosted-chapters-disclosure.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import { prepareManuscriptOpening } from './manuscript-disclosure.ts';
import {
  ContentNotFoundError,
  readThreadOpeningMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import associationSql from './hosted-reading-association.sql';
import projectedSql from './hosted-catalogue-subject-association.sql';
import postSql from './hosted-catalogue-subject-post.sql';

export type HostedSubjectCandidate = HostedSubjectCatalogueRow & {
  source_revision_id: string;
  opening_revision_id: string;
  direct: boolean;
  epoch: number;
};

/** Only Book-home facts. A Post can also qualify through the Subject-home
 * Thread projection. A manuscript always requires a live opening reference. */
export async function hostedSubjectCandidate(
  deps: HostedDependencies,
  subjectId: string,
  catalogueId: string,
  context: ReadContext,
): Promise<HostedSubjectCandidate | null> {
  const route = routeOf(catalogueId);
  if (route === null || routeOf(subjectId) === null) return null;
  const selected = await snapshot(deps, catalogueId, context, async (client) => {
    const book = await associationSql.run(client, {
      catalogue_route: route,
      catalogue_id: catalogueId,
      subject_id: subjectId,
    });
    if (!book?.publication_id || !book.source_revision_id) return null;
    const publication = {
      route: book.route,
      catalogue_id: book.catalogue_id,
      thread_id: book.thread_id,
      publication_id: book.publication_id,
      source_revision_id: book.source_revision_id,
    };
    if (book.thread_id === null)
      return book.opening_revision_id
        ? { ...publication, opening_revision_id: book.opening_revision_id, direct: true }
        : null;
    const post = await postSql.run(client, {
      route,
      thread_id: book.thread_id,
      catalogue_id: catalogueId,
      subject_id: subjectId,
    });
    if (!post) return null;
    return {
      ...publication,
      opening_revision_id: post.head_revision_id,
      direct: routeOf(subjectId) === route && post.direct === true,
    };
  });
  if (!selected.value) return null;
  return { ...selected.value, epoch: selected.anchor.epoch };
}

export async function currentHostedSubjectAssociation(
  deps: HostedDependencies,
  row: HostedSubjectCandidate,
  context: ReadContext,
  subjectId: string,
) {
  if (row.thread_id === null) return currentManuscriptAssociation(deps, row, context, subjectId);
  const threadId = row.thread_id;
  const post = await prepareHostedPostOpening(deps, row.catalogue_id, threadId, context);
  if (
    post.value.visibility !== 'published' ||
    post.value.revisionId !== row.opening_revision_id ||
    post.anchor.partition.partitionNo !== partitionOf(row.route) ||
    post.anchor.epoch !== row.epoch
  )
    return null;

  // A projected Thread can outlive a removed reference. A reply inherits only
  // the readable opening's current Subjects, unless it qualified directly.
  let retained: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
  if (!row.direct && post.value.documentKind === 'reply') {
    const opening = await readThreadOpeningMetadata(deps, threadId, context, (current) => {
      retained = current;
    });
    if (!retained || !opening?.subjectIds.includes(subjectId)) return null;
  } else if (!post.value.subjectIds.includes(subjectId)) return null;

  const final = await post.current(async (client) => {
    const current = await hostedCatalogue(client, row.catalogue_id);
    if (current?.thread_id !== threadId || current.publication_id !== row.publication_id)
      throw new ContentNotFoundError();
  });
  if (
    final.value?.visibility !== 'published' ||
    final.value.revisionId !== row.opening_revision_id ||
    final.anchor.partition.partitionNo !== partitionOf(row.route) ||
    final.anchor.epoch !== row.epoch
  )
    return null;
  if (retained) {
    const opening = await retained();
    if (opening.anchor.epoch !== row.epoch || !opening.value?.subjectIds.includes(subjectId)) return null;
  }
  return final;
}

async function currentManuscriptAssociation(
  deps: HostedDependencies,
  row: HostedSubjectCandidate,
  context: ReadContext,
  subjectId: string,
) {
  const opening = await prepareManuscriptOpening(deps, row.catalogue_id, context);
  const matches = ({ value, anchor }: Pick<typeof opening, 'value' | 'anchor'>) =>
    value.visibility === 'published' &&
    value.revisionId === row.opening_revision_id &&
    anchor.partition.partitionNo === partitionOf(row.route) &&
    anchor.epoch === row.epoch;
  if (!matches(opening)) return null;
  const final = await opening.current(async (client) => {
    const current = await associationSql.run(client, {
      catalogue_route: row.route,
      catalogue_id: row.catalogue_id,
      subject_id: subjectId,
    });
    if (current?.publication_id !== row.publication_id || current.opening_revision_id !== row.opening_revision_id)
      throw new ContentNotFoundError();
  });
  return matches(final) ? final : null;
}

/** Admission for a new selection. A saved address itself grants no access,
 * and historical resume does not require a still-current discovery link. */
export async function readHostedReadingSubjectAssociation(
  deps: HostedDependencies,
  actor: Actor,
  subjectId: string,
  catalogueId: string,
  deadline: number,
) {
  const context = { actor, deadline };
  const row = await hostedSubjectCandidate(deps, subjectId, catalogueId, context);
  if (!row) return null;
  if (!row.direct && row.thread_id !== null) {
    const threadId = row.thread_id;
    const projected = await snapshot(deps, subjectId, context, (client) =>
      projectedSql.run(client, {
        route: routeOf(subjectId)!,
        subject_id: subjectId,
        thread_route: row.route,
        thread_id: threadId,
      }),
    );
    if (projected.value?.thread_id !== threadId) return null;
  }
  const verify = async () => {
    try {
      return (await currentHostedSubjectAssociation(deps, row, context, subjectId)) !== null;
    } catch (error) {
      if (error instanceof ContentNotFoundError) return false;
      throw error;
    }
  };
  if (!(await verify())) return null;
  return {
    publicationId: row.publication_id,
    sourceRevisionId: row.source_revision_id,
    ...(row.thread_id === null ? { openingRevisionId: row.opening_revision_id, verify } : {}),
  };
}

export async function hasHostedReadingSubjectAssociation(
  deps: HostedDependencies,
  actor: Actor,
  subjectId: string,
  catalogueId: string,
  deadline: number,
): Promise<boolean> {
  return (await readHostedReadingSubjectAssociation(deps, actor, subjectId, catalogueId, deadline)) !== null;
}
