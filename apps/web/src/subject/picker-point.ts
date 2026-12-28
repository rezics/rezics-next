import type { KernelClient } from '@rezics/client';
import { dependencyUnavailable } from '../media/kernel';
import { parsePickerPage, type PickerPage } from '../search/header-search/suggestion-page';
import { pickerReadFailure, preparePickerRead, restartPicker, type PickerScope } from '../search/picker-admission';
import type { Release } from './definitions';

/** One exact Subject point. Neither the name index nor its cursor can determine this selection. */
export async function readPickerPoint(
  client: KernelClient,
  query: PickerScope,
  { locale, signal, id }: { locale: string; signal: AbortSignal; id: string },
  readRelease: () => Promise<Release>,
): Promise<PickerPage> {
  const { release, admitted, fetch } = await preparePickerRead(client, query, id, signal, readRelease);
  const withheld = { subjects: [], types: {}, next: null };
  const result = await client.subjects({ id }).get({
    query: { language: locale, includeViewerActions: false, includeDocuments: false, includeCountMaintenance: false },
    fetch,
  });
  signal.throwIfAborted();
  if (result.status === 404 || result.status === 308) return withheld;
  if (result.error || result.status !== 200) pickerReadFailure(result);
  const subject = result.data?.subject;
  if (!subject) throw dependencyUnavailable();
  if (subject.id.toLowerCase() !== id) return withheld;
  // The revision can predate the active release. Check its primary type against today's field definition.
  if (!Object.hasOwn(release.types, subject.type)) restartPicker();
  if (!admitted(subject.type)) return withheld;
  return parsePickerPage(
    {
      subjects: [{ id, type: subject.type, labels: subject.labels, summary: result.data.summary ?? null }],
      types: { [subject.type]: release.types[subject.type]?.labels ?? {} },
      next: null,
    },
    id,
  );
}
