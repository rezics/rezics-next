import { kernelClient, requestLocale } from '../kernel/client';
import { getLocale } from '../paraglide/runtime.js';
import { subjectOf, type LibrarySubject } from '../library/reads';
import type { FavoriteTarget } from './contract';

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

export async function presentSavedSubjects(
  entries: readonly { target: FavoriteTarget | { resourceKind: 'realm_category' } | null }[],
  signal: AbortSignal,
  authorization?: string,
) {
  const targets = entries.flatMap(({ target }) =>
    target && 'resourceKind' in target && target.resourceKind === 'subject' ? [target] : [],
  );
  const subjects = await savedSubjects(
    targets.map((target) => target.resourceId),
    signal,
    authorization,
  );
  for (const target of targets) {
    const subject = subjects.get(target.resourceId);
    if (subject) target.subject = subject;
  }
}
