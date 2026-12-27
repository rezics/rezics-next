import type { RealmDiscussionSubjectsPage } from '@rezics/client';
import { readWithin } from '../../kernel/read-deadline';
import { classificationTypes, type ManagedPage } from './classification-labels';

async function releasedLabels(types: string[], locale: string): Promise<Record<string, string>> {
  if (!types.length) return {};
  const { typeNames } = await import('../../subject/definitions');
  return Object.fromEntries(await typeNames(types, locale));
}

/** Optional display metadata for one admitted page. A slow directory must not block a usable form. */
export async function classificationTypeLabels(
  page: Pick<ManagedPage, 'fields' | 'subjects'>,
  locale: string,
  signal: AbortSignal,
  display: 'editor' | 'compact',
  openingId?: string,
): Promise<Record<string, string>> {
  const labels = await readWithin(
    () => releasedLabels(classificationTypes(page, display, openingId), locale),
    signal,
    750,
  ).catch(() => ({}));
  signal.throwIfAborted();
  return labels;
}

export async function linkedTypeLabels(
  page: Pick<RealmDiscussionSubjectsPage, 'selection' | 'subjects' | 'types'>,
  locale: string,
): Promise<Record<string, string>> {
  const types = page.selection ? [page.selection.type] : page.subjects.length ? [page.subjects[0]!.type] : page.types;
  return releasedLabels(types, locale).catch(() => ({}));
}
