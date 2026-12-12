import type { PageAuthor } from '../identity/read';
import type { ExactRevision } from '../threads/exact-revision';
import type { RevisionDocumentMedia } from '../threads/exact-revision-media';
import type { Report } from './reports-read';

type Post = Pick<
  ExactRevision,
  | 'id'
  | 'threadId'
  | 'revisionId'
  | 'authorId'
  | 'createdAt'
  | 'revisedAt'
  | 'licence'
  | 'availability'
  | 'body'
  | 'mediaIds'
  | 'sha256'
>;
type State = 'available' | 'withheld' | 'erased' | 'unavailable';
type Board = { id: string; title: string | null };
export type ModerationEvidence = {
  moderationEvidence: {
    id: string;
    kind: Report['target']['kind'];
    state: State;
    post: Post | null;
    thread: { id: string; title: string | null } | null;
    board: Board | null;
    author: PageAuthor | null;
    documentMedia: RevisionDocumentMedia;
    exact: boolean;
    viewerId: string;
    now: string;
  };
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
export function moderationEvidence(value: unknown): ModerationEvidence['moderationEvidence'] | null {
  const envelope = record(value);
  return envelope && 'moderationEvidence' in envelope ? (envelope as ModerationEvidence).moderationEvidence : null;
}
