import type { RealmDiscussionSubjectsPage } from '@rezics/client';

export async function linkedTypeLabels(
  page: Pick<RealmDiscussionSubjectsPage, 'selection' | 'subjects' | 'types'>,
  locale: string,
) {
  const types = page.selection ? [page.selection.type] : page.subjects.length ? [page.subjects[0]!.type] : page.types;
  const labels = types.length
    ? await import('../../subject/definitions')
        .then(({ typeNames }) => typeNames(types, locale))
        .catch(() => new Map<string, string>())
    : new Map<string, string>();
  return Object.fromEntries(labels) as Record<string, string>;
}
