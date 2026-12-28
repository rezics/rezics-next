import {
  COLLECTION_TYPE,
  collectionProfile,
  isCollectionMembership,
  type Release,
  type CollectionProfile,
} from '@rezics/definitions/contract';
import type { CollectionMembership, CollectionOccurrence } from '@rezics/operations/resource';
import type { ManagedCollection } from './contract/collection-subject.ts';
import type { Item, ItemStatement } from './contract/item-values.ts';
import type { SubjectSummary, RelatedSubjectSummary } from './contract/summaries.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { SubjectNotFoundError } from './contract/subject-errors.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { SubjectLinksPage, SubjectRelationsPage } from './links.ts';

export function membershipProfile(
  release: Release,
  type: string,
  request: { property?: string; direction?: 'forward' | 'inverse' },
): CollectionProfile {
  const primary = collectionProfile(release, type);
  if (!primary) throw new SubjectNotFoundError();
  const { property, direction } = request;
  if (property === undefined && direction === undefined) return primary;
  if (!property || !direction || !isCollectionMembership(release, type, property, direction))
    throw new ProblemError('invalid_request');
  return { ...primary, property, direction };
}

/** A managed Subject has one native identity. Ordered statements are always paged independently. */
export function managedSubjectResponse(row: ManagedCollection, release: Release, digest: string) {
  const profile = membershipProfile(release, row.type, {});
  const subject: Item = {
    id: row.id,
    type: row.type,
    revision: row.revision,
    release: digest,
    context: GLOBAL_SUBJECT_CONTEXT,
    labels: { und: row.title },
    descriptions: row.description === null ? {} : { und: row.description },
    aliases: {},
    resolution: {},
    relationCounts: {},
    statements: {},
    sourceRecords: [],
  };
  const types = [row.type, ...release.types[COLLECTION_TYPE]!.bases];
  const summary: SubjectSummary = {
    id: row.id,
    type: row.type,
    types,
    creativeWork: types.includes('schema:CreativeWork'),
    label: { value: row.title, language: 'und' },
    cover: null,
    ...(row.description === null ? {} : { description: { value: row.description, language: 'und' } }),
  };
  return {
    subject,
    summary,
    related: {},
    account: null,
    collection: { ...profile, subjectOwner: 'library' as const, capabilities: row.capabilities },
  };
}

export type MembershipOccurrence = CollectionOccurrence & {
  holder: string;
  summary: SubjectSummary | null;
  statement?: ItemStatement;
  related?: Record<string, RelatedSubjectSummary>;
  external?: string | null;
  note?: string | null;
  addedAt?: string;
};

export function managedOccurrence(
  holder: string,
  member: CollectionMembership & { subject?: SubjectSummary },
): MembershipOccurrence {
  return {
    id: member.id,
    holder,
    target: member.target,
    summary: member.subject ?? null,
    note: member.note,
    addedAt: member.addedAt,
    ...(member.resource === undefined ? {} : { resource: member.resource }),
  };
}

/** Preserve the exact assertion. Several current statements may share a selection slot,
 * and repeated targets or identical positions do not identify an occurrence. */
export function editorialOccurrences(
  subject: string,
  page: SubjectRelationsPage | SubjectLinksPage,
): MembershipOccurrence[] {
  if ('relations' in page)
    return page.relations.map(({ statement, target, summary, external, related }) => ({
      id: statement.id,
      holder: subject,
      statement,
      target: target ? { family: 'subject', id: target } : null,
      summary: summary ?? null,
      external,
      ...(related ? { related } : {}),
    }));
  return page.links.flatMap<MembershipOccurrence>(({ subject: holder, statement, assertion, summary, related }) =>
    summary && assertion
      ? [
          {
            id: statement,
            holder,
            target: { family: 'subject', id: holder },
            summary,
            statement: assertion,
            ...(related ? { related } : {}),
          },
        ]
      : [],
  );
}
