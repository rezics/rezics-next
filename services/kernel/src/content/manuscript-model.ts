import type { DocumentSnapshot } from '@rezics/document';
import type { HostedDocumentTarget } from './hosted-chapters-model.ts';

export type ManuscriptInput = Readonly<{
  title: string;
  body: DocumentSnapshot;
  licence: string;
  subjectIds: readonly string[];
}>;

export type ManuscriptRevisionInput = ManuscriptInput &
  Readonly<{
    titleFromRevisionId?: string;
    replaceErasedTitle?: true;
  }>;

export type ManuscriptVisibility = 'draft' | 'published';

/** The selected revision can be historical. Visibility and the edit validator belong to the live document. */
export type ManuscriptView = ManuscriptInput &
  HostedDocumentTarget &
  Readonly<{
    authorId: string;
    headRevisionId: string;
    publishedRevisionId?: string;
    openingChanged?: boolean;
    visibility: ManuscriptVisibility;
  }>;

export type ManuscriptPageInput = Readonly<{ cursor?: string; limit?: number }>;
export type ManuscriptPageItem = HostedDocumentTarget & Readonly<{ title: string; updatedAt: string }>;
export type ManuscriptPage = Readonly<{ items: readonly ManuscriptPageItem[]; nextCursor: string | null }>;
