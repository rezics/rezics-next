import type { Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import type { StudioResult, StudioRevision } from './contract';
import {
  sameHostedTarget,
  type HostedDocumentTarget,
  type HostedOwnedBook,
  type HostedPostTarget,
  type HostedTarget,
} from './hosted-contract';
import type { ManuscriptNative, ManuscriptView } from './manuscript-contract';

export type PointManuscript = Readonly<{
  exact: HostedDocumentTarget;
  body: ManuscriptView['body'];
  view: ManuscriptView;
  viewer: HostedOwnedBook['viewer'];
}>;
export type PointVersion = StudioRevision | PointManuscript;
export type PointVersionReader = {
  owner: HostedOwnedBook;
  locale: Locale;
  manuscripts?: Pick<ManuscriptNative, 'readDocument'>;
};

export function isPointManuscript(owner: HostedOwnedBook, target: HostedDocumentTarget): boolean {
  return (
    owner.item.threadId === null &&
    target.catalogueId === owner.item.catalogueId &&
    target.documentId !== target.catalogueId
  );
}

/** Read the observed pin, even if the author has since saved a newer private draft. */
export async function readPointVersion(
  { owner, locale, manuscripts }: PointVersionReader,
  target: HostedTarget,
  readPost: ((target: HostedPostTarget, signal: AbortSignal) => Promise<StudioResult<StudioRevision>>) | undefined,
  signal: AbortSignal,
): Promise<StudioResult<PointVersion>> {
  const unavailable = (): StudioResult<never> => ({
    ok: false,
    error: { kind: 'unavailable', message: m.studio_book_chapter_unavailable({}, { locale }) },
  });
  if ('postId' in target) return readPost ? readPost(target, signal) : unavailable();
  const { catalogueId, documentId, revisionId } = target;
  if (!manuscripts || !isPointManuscript(owner, target)) return unavailable();
  const result = await manuscripts.readDocument(
    { expectedViewer: owner.viewer, locale, catalogueId, documentId, revisionId },
    signal,
  );
  if (!result.ok) return result;
  const document = result.value;
  if (signal.aborted || document.authorId !== owner.viewer.accountId || !sameHostedTarget(document, target))
    return unavailable();
  return { ok: true, value: { exact: target, body: document.body, view: document, viewer: owner.viewer } };
}
