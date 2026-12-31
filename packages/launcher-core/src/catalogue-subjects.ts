import type { KernelClient } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { maxSubjectSearchCursorLength, rezicsSubjectIdPattern } from '@rezics/launcher-contract';

const limit = 8;

// Subject search has its own cursor budget, larger than the ordinary Library cursor.
function validCursor(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= maxSubjectSearchCursorLength &&
    !!value.trim() &&
    !/[\u0000-\u001f\u007f]/u.test(value)
  );
}

/** Read a single public page. A sparse page can still lead to a selectable title. */
export async function searchCatalogueSubjects<const T extends string>(
  client: KernelClient,
  text: string,
  { types, saved }: { types: T[]; saved?: string },
  locale: string,
  languages: string[],
  signal: AbortSignal,
  cursor?: string,
) {
  signal.throwIfAborted();
  if (cursor !== undefined && !validCursor(cursor)) throw new Error('Restart the catalogue search.');
  const { data, status } = await client.subjects.$search.post(
    {
      text,
      filter: saved === undefined ? { type: { in: types } } : { saved },
      languages,
      descriptions: true,
      limit,
      ...(cursor && { cursor }),
    },
    { fetch: { signal, cache: 'no-store', redirect: 'error', credentials: 'omit' } },
  );
  signal.throwIfAborted();
  if (
    status !== 200 ||
    !data ||
    !('subjects' in data) ||
    !Array.isArray(data.subjects) ||
    data.subjects.length > limit ||
    (data.next !== null && (!validCursor(data.next) || data.next === cursor))
  )
    throw new Error('Could not load catalogue results.');
  const seen = new Set<string>();
  const matches = data.subjects.flatMap(({ id, type: actualType, labels, descriptions }) => {
    const type = types.find((candidate) => candidate === actualType);
    if (!type || typeof id !== 'string' || !rezicsSubjectIdPattern.test(id)) return [];
    const key = id.toLowerCase();
    const title = pickText(labels, locale).text.trim();
    if (!title || seen.has(key)) return [];
    seen.add(key);
    const description = pickText(descriptions ?? {}, locale)
      .text.trim()
      .slice(0, 240);
    return [{ id: key, type, title, ...(description && description !== title && { description }) }];
  });
  return { matches, next: data.next };
}
