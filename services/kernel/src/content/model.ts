import type { CommunityPresentation } from './community-presentation-model.ts';
export type { CommunityPresentation } from './community-presentation-model.ts';
import type { InteractivePresentation } from '@rezics/operations/interactive-post';
import type { DocumentSnapshot } from '@rezics/document';
import type { Actor } from '../request/access.ts';
import type { Partition } from '../partition/partition.ts';

export type ContentId = string;
export type BoardId = ContentId;
export type ThreadId = ContentId;
export type PostId = ContentId;
export type RevisionId = ContentId;
export type ReportId = ContentId;
export type MediaId = ContentId;
export type Route = number;
export type SecurityRevision = string;
export type Visibility = 'published' | 'draft' | 'protected' | 'taken_down';
export type Availability = 'available' | 'erased';
export type Component = Readonly<{ partition: number; epoch: number; position: bigint; transactionId: string }>;
export type ContentCommandValue = Readonly<{ threadId: ThreadId; itemId: PostId; revisionId: RevisionId }>;
export type ReviewVoteCitation = Readonly<{ questionId: string; units: number; revision: number }>;

export type FeedReviewContext = Readonly<{
  target:
    | Readonly<{
        state: 'available';
        subject: Readonly<{
          id: ContentId;
          kind: string;
          label: Readonly<{ value: string; language: string }> | null;
        }>;
      }>
    | Readonly<{ state: 'absent' | 'withheld' }>;
  citation:
    | Readonly<{
        state: 'available';
        question: Readonly<{
          id: ContentId;
          revision: number;
          label: string;
          grain: 'work' | 'release' | 'episode' | 'character';
          scale: Readonly<{ min: number; max: number; displayStep: number }>;
        }>;
        units: number;
        voteRevision: number;
      }>
    | Readonly<{ state: 'absent' | 'withheld' }>;
}>;

export type FeedParentAuthor = Readonly<{ id: ContentId; displayName: string | null; handle: string | null }>;
export type FeedParentContext =
  | Readonly<{ kind: 'opening' }>
  | Readonly<{
      kind: 'reply';
      parent:
        | Readonly<{
            state: 'available';
            id: PostId;
            revisionId: RevisionId;
            createdAt: string;
            publishedByDelegate?: true;
            author: FeedParentAuthor | null;
            excerpt: string | null;
            language: string | null;
            spoiler: boolean;
          }>
        | Readonly<{ state: 'removed'; id: PostId }>
        | Readonly<{ state: 'withheld' }>;
    }>;

export type ItemMetadata = Readonly<{
  id: PostId;
  threadId: ThreadId;
  route: Route;
  authorId: ContentId;
  publishedByDelegate?: true;
  parentId: PostId | null;
  licence: string;
  subjectIds: readonly ContentId[];
  boardId: BoardId;
  visibility: Visibility;
  securityRevision: SecurityRevision;
  availability: Availability;
  createdAt: string;
  revisedAt: string | null;
  sha256: string;
  mediaIds: readonly MediaId[];
  voteCitation: ReviewVoteCitation | null;
  voteCitations?: ReviewVoteCitation[];
}>;

export type RevisionMetadata = Readonly<{
  id: RevisionId;
  itemId: PostId;
  threadId: ThreadId;
  route: Route;
  authorId: ContentId;
  publishedByDelegate?: true;
  licence: string;
  subjectIds: readonly ContentId[];
  boardId: BoardId;
  createdAt: string;
  revisedAt: string | null;
  sha256: string;
  mediaIds: readonly MediaId[];
  voteCitation: ReviewVoteCitation | null;
  voteCitations?: ReviewVoteCitation[];
}>;

export type ErasedPlaceholder = Readonly<{
  id: PostId;
  threadId: ThreadId;
  route: Route;
  parentId: PostId | null;
  removed: true;
  availability: 'erased';
  body: null;
  sha256: null;
}>;
export type ItemView = Readonly<
  ItemMetadata & { revisionId: RevisionId } & (
      | { body: DocumentSnapshot; availability: 'available'; presentation?: InteractivePresentation }
      | { body: null; availability: 'erased' }
    )
>;
export type PostEntry = ItemView | ErasedPlaceholder;
export type RevisionView = Readonly<
  RevisionMetadata &
    (
      | { body: DocumentSnapshot; availability: 'available'; presentation?: InteractivePresentation }
      | { body: null; availability: 'erased' }
    )
>;

export type ThreadView = Readonly<{
  interactivePilot?: true;
  id: ThreadId;
  route: Route;
  authorId: ContentId;
  publishedByDelegate?: true;
  kind: 'discussion' | 'review';
  question?: true;
  comment?: true;
  publishedAt?: string;
  title: string | null;
  licence: string;
  subjectIds: readonly ContentId[];
  boardId: BoardId;
  placeId: ContentId;
  visibility: Visibility;
  securityRevision: SecurityRevision;
  availability: Availability;
  createdAt: string;
  firstPost: PostEntry;
}>;

export function isErasedPlaceholder(
  entry: Readonly<{ availability: Availability | 'withheld'; revisionId?: RevisionId }>,
): entry is ErasedPlaceholder {
  return entry.availability === 'erased' && 'removed' in entry && !('revisionId' in entry);
}

export type BoardView = Readonly<{
  id: BoardId;
  realmId: string | null;
  community: CommunityPresentation | null;
  route: Route;
  title: string | null;
  purpose: 'discussion' | 'reviews';
  visibility: Visibility;
  securityRevision: SecurityRevision;
  availability: Availability;
  createdAt: string;
}>;

export type BoardRecord = Omit<BoardView, 'community'>;

export type PublishingAs = Readonly<{ accountId: ContentId; grantId: ContentId }>;

export type ThreadInput = Readonly<{
  presentation?: import('@rezics/operations/interactive-post').InteractiveAttachment;
  precondition?: import('./schemas.ts').OpeningReview;
  fic?: import('@rezics/operations/fic-post').FicAttachment;
  publishingAs?: PublishingAs;
  externalContribution?: Readonly<{ provider: 'telegram'; userId: string }>;
  placeId: ContentId;
  kind?: 'discussion' | 'review';
  classification?: import('./discussion-classification.ts').ClassificationSelection;
  question?: true;
  comment?: true;
  subjectId?: ContentId;
  subjectIds?: readonly ContentId[];
  title: string | null;
  body: unknown;
  licence: string;
  visibility: 'published' | 'draft' | 'protected';
  reviewTagIds?: string[];
  voteCitation?: ReviewVoteCitation;
  voteCitations?: ReviewVoteCitation[];
  poll?: import('./community-poll-store.ts').CommunityPollInput;
}>;
export type PostInput = Readonly<{
  presentation?: import('@rezics/operations/interactive-post').InteractiveAttachment;
  precondition?: import('./schemas.ts').ReplyReview;
  fic?: import('@rezics/operations/fic-post').FicAttachment;
  publishingAs?: PublishingAs;
  externalContribution?: Readonly<{ provider: 'telegram'; userId: string }>;
  threadId: ThreadId;
  visibility?: 'published' | 'draft' | 'protected';
  body: unknown;
  licence: string;
  subjectIds?: readonly ContentId[];
  boardId?: BoardId;
  parentId?: PostId | null;
  mediaIds?: readonly MediaId[];
}>;
export type RevisionInput = Readonly<{
  presentation?: import('@rezics/operations/interactive-post').InteractiveAttachment | null;
  fic?: import('@rezics/operations/fic-post').FicAttachment;
  classification?: import('./discussion-classification.ts').ClassificationSelection;
  /** When supplied, body is the translation. The locked head supplies the original. */
  translation?: import('./post-languages.ts').TranslationInput;
  threadId: ThreadId;
  /** Thread opening title, committed with this body revision. */
  title?: string;
  visibility?: 'published' | 'draft';
  itemId: PostId;
  body: unknown;
  licence?: string;
  subjectIds?: readonly ContentId[];
  boardId?: BoardId;
  mediaIds?: readonly MediaId[];
  /** Head the caller last observed. Required for discussion titles; the digest records an omitted head. */
  expectedRevisionId?: string | null;
  reviewTagIds?: string[];
  voteCitation?: ReviewVoteCitation;
  voteCitations?: ReviewVoteCitation[];
}>;
export type PostBlockRevisionInput = Pick<RevisionInput, 'threadId' | 'itemId'> &
  Readonly<{
    block: Readonly<{ baseRevisionId: string; sourceRevisionId: string; blockId: string }>;
  }>;
export type RequestContext = Readonly<{ idempotencyKey: string; deadline: number; requestId: string }>;
export type AnchoredPosition = Readonly<{ partition: Partition; epoch: number; position: bigint }>;
export type Anchored<T> = Readonly<{ value: T; anchor: AnchoredPosition }>;
export type ReadContext = Readonly<{ actor: Actor; deadline: number; translationRevisionId?: string }>;
export type Page<T> = Readonly<{ entries: readonly T[]; nextCursor: string | null; anchor: AnchoredPosition }>;
export type UnfinishedPortError = Error & { readonly port: string };

export function unfinishedPort(port: string): UnfinishedPortError {
  const error = new Error(`Content port is unfinished: ${port}`) as UnfinishedPortError;
  error.name = 'UnfinishedPortError';
  Object.defineProperty(error, 'port', { value: port, enumerable: true });
  return error;
}
