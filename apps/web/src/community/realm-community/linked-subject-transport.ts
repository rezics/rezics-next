import {
  isPlatformClosedError,
  type RealmDiscussionSubjectsPage,
  type RealmDiscussionSubjectsQuery,
} from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { problemCode } from '../../kernel/problem-code';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { isSubjectType, isSubjectId, matchesSubjectSelection, directoryPosition } from './linked-subject-address';

type Input = RealmDiscussionSubjectsQuery & { realmId: string; subject: string; locale: string };
type Result =
  | { kind: 'ready'; page: RealmDiscussionSubjectsPage; typeLabels: Record<string, string> }
  | { kind: 'denied'; refreshExposure?: true }
  | { kind: 'stale' | 'unavailable' };

function inputOf(value: Input): Input {
  if (
    !isSubjectId(value?.realmId) ||
    typeof value.subject !== 'string' ||
    !value.subject ||
    value.subject.length > 256 ||
    typeof value.locale !== 'string' ||
    value.locale.length > 64 ||
    (value.subjectType !== undefined && !isSubjectType(value.subjectType)) ||
    (value.subjectId !== undefined && (!value.subjectType || !isSubjectId(value.subjectId))) ||
    (value.directoryCursor !== undefined &&
      (typeof value.directoryCursor !== 'string' || !directoryPosition.test(value.directoryCursor))) ||
    (value.threadCursor !== undefined &&
      (!value.subjectId || typeof value.threadCursor !== 'string' || !directoryPosition.test(value.threadCursor)))
  )
    throw new Error('Invalid Realm discussion Subject request');
  return value;
}

export const readDiscussionSubjects = createServerFn({ method: 'GET' })
  .validator(inputOf)
  .handler(async ({ data }): Promise<Result> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { realmId, subject, locale, subjectType, subjectId, directoryCursor, threadCursor } = data;
    const request = getRequest();
    try {
      return await readWithin(
        async (signal): Promise<Result> => {
          await prepareSession(request, env as Partial<SessionEnv>);
          const authorization = viewerCredential(request);
          if (!authorization || sessionSubject(request) !== subject) return { kind: 'denied', refreshExposure: true };
          signal.throwIfAborted();
          const result = await kernelClient(locale, authorization)
            .realms({ realmId })
            .discussionSubjects.get({
              query: {
                ...(subjectType ? { subjectType } : {}),
                ...(subjectId ? { subjectId } : {}),
                ...(directoryCursor ? { directoryCursor } : {}),
                ...(threadCursor ? { threadCursor } : {}),
              },
              fetch: { cache: 'no-store', redirect: 'manual', signal },
            });
          if (result.status === 401 || result.status === 403) return { kind: 'denied', refreshExposure: true };
          if (result.status === 404) return { kind: 'denied' };
          if (
            result.status === 400 &&
            (directoryCursor || threadCursor) &&
            problemCode(result.error) === 'invalid_cursor'
          )
            return { kind: 'stale' };
          if (
            result.status !== 200 ||
            result.error ||
            !result.data ||
            !matchesSubjectSelection(result.data, realmId, data)
          )
            return { kind: 'unavailable' };
          const page = result.data;
          const types = page.selection
            ? [page.selection.type]
            : page.subjects.length
              ? [page.subjects[0]!.type]
              : page.types;
          const labels = types.length
            ? await import('../../subject/definitions')
                .then(({ typeNames }) => typeNames(types, locale))
                .catch(() => new Map<string, string>())
            : new Map<string, string>();
          signal.throwIfAborted();
          return { kind: 'ready', page, typeLabels: Object.fromEntries(labels) };
        },
        request.signal,
        2_000,
      );
    } catch (error) {
      return isPlatformClosedError(error) ? { kind: 'denied', refreshExposure: true } : { kind: 'unavailable' };
    }
  });
