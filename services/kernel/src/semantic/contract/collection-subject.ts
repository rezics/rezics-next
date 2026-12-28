import type { COLLECTION_TYPE, CollectionCapability } from '@rezics/definitions/contract';
import type { CollectionMembership } from '@rezics/operations/resource';
import type { SubjectSummary } from './summaries.ts';

export type ManagedCollection = {
  id: string;
  type: typeof COLLECTION_TYPE;
  title: string;
  description: string | null;
  revision: number;
  capabilities: CollectionCapability[];
};

/** The native owner checks the parent and each member with the actual viewer on every read. */
export type ManagedCollectionReader<Viewer> = {
  readCollectionSubject(viewer: Viewer, id: string, deadline: number): Promise<ManagedCollection | null>;
  listMembers(
    viewer: Viewer,
    id: string,
    options: { cursor?: string; limit: number },
    deadline: number,
    projection: 'disclosed',
    languages: readonly string[],
    binding: { release: string; revision: number },
  ): Promise<{ members: (CollectionMembership & { subject?: SubjectSummary })[]; next: string | null }>;
};
