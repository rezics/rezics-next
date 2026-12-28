import type { KernelClient } from '@rezics/client';
import { dependencyUnavailable, problem } from '../media/kernel';
import type { Release } from '../subject/definitions';
import { parseCatalogueSearchPage } from './discovery';
import { parsePickerPage, type PickerPage } from './header-search/suggestion-page';
import { pickerReadFailure, preparePickerRead, restartPicker } from './picker-admission';
import { SEARCH_CURSOR_LIMIT } from './search-window/history';
import type { SuggestQuery } from './suggestions';

/** One native Search page for a name, independent of the suggestion prefix. */
export async function readPickerMatches(
  client: KernelClient,
  query: SuggestQuery,
  { signal, cursor }: { signal: AbortSignal; cursor: string | undefined },
  readRelease: () => Promise<Release>,
): Promise<PickerPage> {
  signal.throwIfAborted();
  if (cursor !== undefined && (!cursor || cursor.length > SEARCH_CURSOR_LIMIT))
    throw problem(400, 'invalid_request', 'Invalid picker continuation');
  const { filter, release, admitted, fetch } = await preparePickerRead(client, query, undefined, signal, readRelease);

  const result = await client.subjects.$search.post(
    {
      text: query.q,
      languages: query.languages,
      limit: query.limit,
      descriptions: true,
      ...(filter && { filter }),
      ...(cursor && { cursor }),
    },
    { fetch },
  );
  signal.throwIfAborted();
  if (result.error || result.status !== 200) pickerReadFailure(result);
  const page = parseCatalogueSearchPage(result.data);
  if (!page || page.subjects.length > query.limit) throw dependencyUnavailable();
  const types: PickerPage['types'] = {};
  const subjects = page.subjects.map(({ id, type, labels, summary, facts }) => {
    if (!Object.hasOwn(release.types, type)) restartPicker();
    if (!admitted(type)) throw dependencyUnavailable();
    types[type] = release.types[type]?.labels ?? {};
    const details =
      facts &&
      Object.fromEntries(
        Object.entries(facts).map(([property, values]) => [
          property,
          values.map((value) => (value.kind === 'time' ? { kind: 'time', year: value.year } : value)),
        ]),
      );
    return { id, type, labels, summary, ...(details && { facts: details }) };
  });
  return parsePickerPage({ subjects, types, next: page.next }, undefined, cursor);
}
