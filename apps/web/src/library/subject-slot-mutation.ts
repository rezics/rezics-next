import { kernelClient } from '../kernel/client';
import { isPlatformClosedError, isPlatformClosedProblem } from '../session/reading-policy';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader, validExpectedReader } from '../session/expected-reader';
import { kernelHeaders } from './collections/collection-records';
import { changePersonalLibraryEntry, libraryEntryStateWrite, removePersonalLibraryEntry } from './shelf/entries-read';
import type { SubjectLibraryMutation, SubjectLibraryMutationResponse, SubjectSlotEntry } from './subject-slot-contract';

function problemCode(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const body = value as { value?: unknown; code?: unknown };
  const detail = body.value && typeof body.value === 'object' ? (body.value as { code?: unknown }) : body;
  return typeof detail.code === 'string' ? detail.code : undefined;
}

export async function applySubjectLibraryMutation(
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: SubjectLibraryMutation,
): Promise<SubjectLibraryMutationResponse> {
  try {
    if (input.intent === 'entry') {
      const client = kernelClient();
      if (input.action === 'clear') {
        if (!Number.isSafeInteger(input.revision) || !input.revision || input.revision < 1)
          return { result: 'unavailable' };
        const removed = await removePersonalLibraryEntry(client, request, sessionEnv, {
          subjectId: input.subjectId,
          ...(input.expectedReader === undefined ? {} : { expectedReader: input.expectedReader }),
          ...(input.expectedCredential === undefined ? {} : { expectedCredential: input.expectedCredential }),
          revision: input.revision,
          ...(input.incarnationId === undefined ? {} : { incarnationId: input.incarnationId }),
          idempotencyKey: input.idempotencyKey,
        });
        if (removed.ok) return { result: 'cleared', entry: null, ...(removed.undo ? { undo: removed.undo } : {}) };
        if (removed.reason === 'conflict')
          return {
            result: 'conflict',
            entry: {
              subjectId: removed.entry.subjectId,
              state: removed.entry.state,
              ...(removed.entry.audience ? { audience: removed.entry.audience } : {}),
              revision: removed.entry.revision,
              updatedAt: removed.entry.updatedAt,
              ...(removed.entry.incarnationId === undefined ? {} : { incarnationId: removed.entry.incarnationId }),
            },
          };
        return { result: removed.reason === 'closed' ? 'closed' : 'unavailable' };
      }
      if (!input.state || libraryEntryStateWrite(input.state) === undefined) return { result: 'unavailable' };
      const saved = await changePersonalLibraryEntry(client, request, sessionEnv, {
        subjectId: input.subjectId,
        ...(input.expectedReader === undefined ? {} : { expectedReader: input.expectedReader }),
        ...(input.expectedCredential === undefined ? {} : { expectedCredential: input.expectedCredential }),
        state: input.state,
        ...(input.exactSubject && { exactSubject: input.exactSubject }),
        ...(input.audience ? { audience: input.audience } : {}),
        ...(input.revision === undefined ? {} : { revision: input.revision }),
        ...(input.incarnationId === undefined ? {} : { incarnationId: input.incarnationId }),
        idempotencyKey: input.idempotencyKey,
      });
      if (saved.ok && saved.entry) return { result: 'saved', entry: saved.entry as SubjectSlotEntry };
      if (saved.ok) return { result: 'unavailable' };
      if (saved.reason === 'conflict')
        return {
          result: 'conflict',
          entry: {
            subjectId: saved.entry.subjectId,
            state: saved.entry.state,
            ...(saved.entry.audience ? { audience: saved.entry.audience } : {}),
            revision: saved.entry.revision,
            updatedAt: saved.entry.updatedAt,
            ...(saved.entry.incarnationId === undefined ? {} : { incarnationId: saved.entry.incarnationId }),
          },
        };
      if (saved.reason === 'unsupported_library_profile') return { result: 'unsupported_library_profile' };
      return { result: saved.reason === 'closed' ? 'closed' : 'unavailable' };
    }
    if (!input.collectionId || !input.expectedVisibility || !validExpectedReader(input))
      return { result: 'unavailable' };
    const authorization = await prepareExpectedReader(request, sessionEnv, input);
    if (!authorization) return { result: 'unavailable' };
    const client = kernelClient();
    const body = {
      target: { family: 'subject' as const, id: input.subjectId },
      expectedVisibility: input.expectedVisibility,
    };
    const added = await client.collections({ collectionId: input.collectionId }).members.post(body, {
      headers: kernelHeaders(authorization, input.idempotencyKey),
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (added.error) {
      if (isPlatformClosedProblem(added.status, added.error.value)) return { result: 'closed' };
      if (added.status === 409 && problemCode(added.error) === 'conflict') return { result: 'destination-changed' };
      if (added.status === 409 && problemCode(added.error) === 'collection_full') return { result: 'collection-full' };
      if (added.status === 409 && problemCode(added.error) === 'dynamic_membership_immutable')
        return { result: 'dynamic' };
      return { result: 'unavailable' };
    }
    const member = added.data?.member;
    return {
      result: 'added',
      ...(member?.id && member.subjectId === input.subjectId ? { addedMemberId: member.id } : {}),
    };
  } catch (error) {
    return { result: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
