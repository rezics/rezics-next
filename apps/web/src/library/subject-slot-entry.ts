import type { KernelClient } from '@rezics/client';
import { operationIsAdmitted } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { isPlatformClosedError } from '../session/reading-policy';
import { readRelease } from '../subject/definitions';
import { libraryStateLabel, libraryStateOptions, libraryStateRole } from './profiles';
import { libraryFullQuery } from './read-query';
import { readLibraryResult } from './read-result';
import type { SubjectSlotSession } from './subject-slot';
import type { SubjectSlotEntry } from './subject-slot-contract';

/** A missing Entry is a valid first save. A failed read must never offer a blind write. */
export async function readSubjectSlotEntry(
  client: KernelClient,
  subjectId: string,
  authorization: string,
  options: { exposure?: ReturnType<typeof readSlotExposure>; signal?: AbortSignal } = {},
) {
  const { signal } = options;
  const exposure = await (options.exposure ?? readSlotExposure(client, authorization, signal));
  signal?.throwIfAborted();
  if (exposure.entryClosed) return { state: 'closed', value: null } as const;
  try {
    const result = await client.libraryEntries({ subjectId }).get({
      query: libraryFullQuery(),
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (result.status === 404) return { state: 'ready', value: null } as const;
    if (result.status === 401) return { state: 'signed-out', value: null } as const;
    const entry = readLibraryResult(result).libraryEntry;
    if (
      entry?.subjectId !== subjectId ||
      typeof entry.state !== 'string' ||
      !entry.state ||
      !Number.isSafeInteger(entry.revision) ||
      entry.revision < 1
    )
      return { state: 'unavailable', value: null } as const;
    return { state: 'ready', value: entry } as const;
  } catch (error) {
    signal?.throwIfAborted();
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable', value: null } as const;
  }
}

export async function presentSubjectSlotEntry(
  identity: Extract<SubjectSlotSession, { state: 'signed-in' }>,
  subjectId: string,
  entry: SubjectSlotEntry | null,
  type: string | undefined,
  locale: string,
) {
  const provenance = {
    viewer: identity.subject,
    csrfToken: identity.csrfToken,
    subjectId,
    readId: crypto.randomUUID(),
  };
  if (!type) return { provenance, stateOptions: [] };
  const release = await readRelease().catch(() => undefined);
  if (!release) return { provenance, stateOptions: [] };
  const stateOptions = libraryStateOptions(release, type, locale).map((choice) => {
    const role = libraryStateRole(release, type, choice.id);
    return role ? { ...choice, role } : choice;
  });
  return {
    provenance,
    stateOptions,
    ...(entry
      ? { entryStateLabel: libraryStateLabel(release, type, entry.state, locale)?.text ?? m.library_other() }
      : {}),
  };
}

export async function readSlotExposure(client: KernelClient, authorization: string, signal?: AbortSignal) {
  try {
    const result = await client.platform.exposure.get({
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    const groups = result.data?.admitted;
    // Only an explicit omission can save the point read. A failed discovery still takes the native path.
    const entryClosed =
      !result.error &&
      result.status === 200 &&
      Array.isArray(groups) &&
      groups.every((group) => typeof group === 'string') &&
      !operationIsAdmitted('library_entry.get', groups);
    return { admitted: Array.isArray(groups) ? groups : [], entryClosed };
  } catch {
    return { admitted: [] as string[], entryClosed: false };
  }
}
