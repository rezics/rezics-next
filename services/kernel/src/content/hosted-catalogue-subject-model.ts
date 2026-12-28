import { HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import { type HostedDocumentTarget, type HostedPostTarget } from './hosted-chapters-model.ts';

export { HOSTED_PAGE_LIMIT };

export type HostedSubjectCatalogueItem = Readonly<{
  catalogueId: string;
  revisionId: string;
  kind: 'publication';
  sourceRevisionId: string | null;
  threadId: string | null;
  title?: string;
  latestChapter?: {
    title: string;
    releasedAt: string;
    occurrenceId: string;
    language: string | null;
    body: Omit<HostedDocumentTarget, 'catalogueId'> | Omit<HostedPostTarget, 'threadId'>;
  };
}>;

export type HostedSubjectCataloguePage = Readonly<{
  subjectId: string;
  items: readonly HostedSubjectCatalogueItem[];
  nextCursor: string | null;
}>;

export type HostedSubjectCatalogueQuery = Readonly<{
  limit?: number;
  cursor?: string;
  includeTitle?: '1';
}>;

export type HostedSubjectCatalogueRow = Readonly<{
  route: number;
  catalogue_id: string;
  thread_id: string | null;
  publication_id: string;
}>;

export function hostedSubjectPageLimit(limit: number | undefined): number {
  const value = limit ?? HOSTED_PAGE_LIMIT;
  if (!Number.isInteger(value) || value < 1 || value > HOSTED_PAGE_LIMIT) return -1;
  return value;
}
