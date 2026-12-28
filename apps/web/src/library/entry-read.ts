import type { KernelClient } from '@rezics/client';
import { pickText, subjectOriginalLanguage } from '@rezics/composition';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { assertPublicCacheReadAllowed } from '../security/page-cache';
import type { SessionEnv } from '../session/client';
import { isPlatformClosedError } from '../session/reading-policy';
import { subjectOf, type LibrarySubject } from './subject-summary';
import { presentSubjectSlotEntry, readSubjectSlotEntry } from './subject-slot-entry';
import { readSubjectSlotSession } from './subject-slot';
import type { SubjectLibrarySlotData } from './subject-slot-contract';

export type LibraryEntryVisit =
  | { state: 'signed-out' | 'closed' | 'unavailable' }
  | { state: 'ready'; locale: Locale; subject: LibrarySubject; data: SubjectLibrarySlotData };

/** Resolve the addressed Subject when there is no saved Entry or FULL did not embed its summary. */
async function readEntrySubject(
  client: KernelClient,
  subjectId: string,
  authorization: string,
  locale: Locale,
  signal: AbortSignal,
) {
  const result = await client.subjects({ id: subjectId }).get({
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual', signal },
  });
  if (result.error || result.status !== 200 || result.data?.subject.id !== subjectId) return null;
  const { subject, summary } = result.data;
  if (summary && (summary.id !== subjectId || summary.type !== subject.type)) return null;
  if (summary?.label) return subjectOf(summary);
  const selected = pickText(subject.labels ?? {}, locale, subjectOriginalLanguage(subject.statements));
  return subjectOf({
    id: subject.id,
    type: subject.type,
    ...(summary ? { types: summary.types, cover: summary.cover } : {}),
    label: selected.text && selected.lang ? { value: selected.text, language: selected.lang } : null,
  });
}

export async function loadLibraryEntryVisit(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  subjectId: string,
  locale: Locale,
): Promise<LibraryEntryVisit> {
  assertPublicCacheReadAllowed(request, 'Library Entry');
  const identity = await readSubjectSlotSession(request, sessionEnv);
  if (identity.state !== 'signed-in') return { state: identity.state };
  const result = await readSubjectSlotEntry(client, subjectId, identity.authorization, { signal: request.signal });
  if (result.state !== 'ready') return { state: result.state };
  const entry = result.value;
  try {
    const subject =
      subjectOf(entry?.subject) ??
      (await readEntrySubject(client, subjectId, identity.authorization, locale, request.signal));
    if (subject?.id !== subjectId || typeof subject.type !== 'string' || !subject.type) return { state: 'unavailable' };
    if (subject.label === subject.id) subject.label = m.subject_value_unlabelled({}, { locale });
    const presentation = await presentSubjectSlotEntry(identity, subjectId, entry, subject.type, locale);
    request.signal.throwIfAborted();
    return {
      state: 'ready',
      locale,
      subject,
      data: {
        session: 'signed-in',
        csrfToken: identity.csrfToken,
        ...presentation,
        entryAvailable: true,
        entry: entry && {
          subjectId,
          audience: entry.audience,
          state: entry.state,
          revision: entry.revision,
          ...(entry.incarnationId === undefined ? {} : { incarnationId: entry.incarnationId }),
          ...(Number.isFinite(Date.parse(entry.updatedAt)) ? { updatedAt: entry.updatedAt } : {}),
        },
        publicCollections: null,
        publicCollectionsNext: null,
        collectionsLoaded: false,
        collections: null,
        labels: null,
      },
    };
  } catch (error) {
    request.signal.throwIfAborted();
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
