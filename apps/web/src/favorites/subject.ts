import { isCatalogueTarget } from '@rezics/operations/resource';
import { readPageAuthors } from '../identity/read';
import { kernelClient, requestLocale } from '../kernel/client';
import { getLocale } from '../paraglide/runtime.js';
import { subjectOf, type LibrarySubject } from '../library/subject-summary';
import type { FavoriteTarget } from './saved-source';

// Both lists are bounded at 20, within the 32-item preview read. Only disclose exact matches from
// the same reader. A redirect or a partial preview never changes a saved link or its authority.
export async function savedSubjects(ids: string[], signal: AbortSignal, authorization?: string) {
  const subjects = new Map<string, LibrarySubject>();
  const wanted = new Set(ids);
  if (!wanted.size) return subjects;
  const result = await kernelClient(requestLocale() ?? getLocale(), authorization)
    .subjects.previews.get({
      query: { ids: [...wanted].join(',') },
      fetch: { cache: 'no-store', redirect: 'manual', signal },
    })
    .catch(() => null);
  if (result?.status !== 200 || !result.data) return subjects;
  for (const { original, summary, typeLabel } of result.data.previews) {
    if (!wanted.has(original) || original !== summary.id) continue;
    const subject = subjectOf(summary);
    if (!subject) continue;
    if (typeLabel) subject.typeLabel = typeLabel;
    subjects.set(original, subject);
  }
  return subjects;
}

export async function presentSavedTargets(
  entries: readonly { target: FavoriteTarget | { resourceKind: 'realm_category' | 'page' } | null }[],
  signal: AbortSignal,
  authorization?: string,
) {
  const targets = entries.flatMap(({ target }) =>
    target && 'family' in target && isCatalogueTarget(target) ? [target] : [],
  );
  const posts = entries.flatMap(({ target }) =>
    authorization && target && 'family' in target && target.family === 'post' && target.post
      ? [{ target, authorId: target.post.authorId }]
      : [],
  );
  const [subjects, authors] = await Promise.all([
    savedSubjects(
      targets.map((target) => target.id),
      signal,
      authorization,
    ),
    posts.length
      ? readPageAuthors(
          kernelClient(requestLocale() ?? getLocale(), authorization),
          posts.map(({ authorId }) => authorId),
          signal,
        )
      : null,
  ]);
  for (const { target, authorId } of posts) {
    const author = authors?.[authorId];
    if (author && author.state !== 'deleted') {
      const { id, handle, displayName } = author;
      const avatar = 'avatar' in author ? author.avatar : null;
      target.author = { id, handle, displayName, avatar: avatar ?? null };
    }
  }
  for (const target of targets) {
    const subject = subjects.get(target.id);
    if (subject) target.subject = subject;
  }
}
