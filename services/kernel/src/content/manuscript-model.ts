import type { DocumentSnapshot } from '@rezics/document';
import type { HostedDocumentTarget } from './hosted-chapters-model.ts';

export type ManuscriptByline = Readonly<{ claimId: string; subjectId: string; label: string }>;
export type ManuscriptBookInput = ManuscriptInput & Readonly<{ byline?: ManuscriptByline | null }>;

export type ManuscriptInput = Readonly<{
  title: string;
  body: DocumentSnapshot;
  licence: string;
  subjectIds: readonly string[];
}>;

export type ManuscriptRevisionInput = ManuscriptBookInput &
  Readonly<{
    titleFromRevisionId?: string;
    replaceErasedTitle?: true;
  }>;

export type ManuscriptVisibility = 'draft' | 'published';

/** The selected revision can be historical. Visibility and the edit validator belong to the live document. */
export type ManuscriptView = ManuscriptBookInput &
  HostedDocumentTarget &
  Readonly<{
    authorId: string;
    accountLabel?: string;
    headRevisionId: string;
    publishedRevisionId?: string;
    openingChanged?: boolean;
    visibility: ManuscriptVisibility;
  }>;

export type ManuscriptPageInput = Readonly<{ cursor?: string; limit?: number }>;
export type ManuscriptPageItem = HostedDocumentTarget & Readonly<{ title: string; updatedAt: string }>;
export type ManuscriptPage = Readonly<{
  /** Present on revision pages, including when all rows in the window were withheld. */
  headRevisionId?: string;
  items: readonly ManuscriptPageItem[];
  nextCursor: string | null;
}>;
