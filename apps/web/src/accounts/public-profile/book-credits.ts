import type { SubjectPageData } from '../../features/pages/page-model';
import { pageProfile } from '../../features/pages/account-profile-reading';
import { subjectRead } from '../../features/pages/subject-read';
import { accountHref } from '../../subject/subject-href';
import { isCanonicalPublicHandle } from './handle';

export type ProfileAuthor = { account: string; handle: string; id: string; label: string };

export function profileAuthor(page: SubjectPageData): ProfileAuthor | undefined {
  const profile = pageProfile(page);
  const subject = profile?.subject;
  if (
    !profile?.verified ||
    profile.movedTo ||
    !isCanonicalPublicHandle(profile.handle) ||
    profile.handle !== page.account?.handle ||
    !subject ||
    subject.id !== page.subject ||
    subject.type !== 'schema:Person' ||
    subjectRead(page)?.subject.type !== 'schema:Person'
  )
    return;
  return { account: profile.id, handle: profile.handle, id: subject.id, label: subject.label };
}

export function authorHref(locale: string, handle: string, via?: string, author?: string, cursor?: string) {
  const query = new URLSearchParams();
  if (author) query.set('booksBy', author);
  if (author && cursor) query.set('bookCursor', cursor);
  if (via) query.set('via', via);
  return accountHref(locale, handle) + (query.size ? '?' + query : '');
}
