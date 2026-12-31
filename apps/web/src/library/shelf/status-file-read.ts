import { shelfStatusFileLimit } from '@rezics/operations/agent-handoff';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { kernelClient, requestLocale, type SessionEnv } from '../../kernel/client';
import { matchesExpectedReader, prepareExpectedReader } from '../../session/expected-reader';
import { readRelease } from '../../subject/definitions';
import { libraryStateLabel, libraryStateOptions } from '../profiles';
import { readSlotExposure, readSubjectSlotEntry } from '../subject-slot-entry';
import { subjectOf } from '../subject-summary';
import type { StatusEntry } from './status-proposal';

const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$', maxLength: 36 });
const lookup = t.Object(
  { viewer: id, subjectIds: t.Array(id, { minItems: 1, maxItems: shelfStatusFileLimit, uniqueItems: true }) },
  { additionalProperties: false },
);

// Only the viewer and exact Subject IDs leave the browser. The suggested status and versions stay local.
export const readStatusEntries = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (!Value.Check(lookup, input)) throw new Error('Invalid shelf selection');
    return input;
  })
  .handler(async ({ data }): Promise<StatusEntry[] | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const expected = { expectedReader: data.viewer, expectedCredential: request.headers.get('x-csrf-token') ?? '' };
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, expected);
    if (!authorization) return null;
    const locale = requestLocale(request) ?? 'en';
    const client = kernelClient(locale);
    const signal = request.signal;
    const exposure = readSlotExposure(client, authorization, signal);
    const release = await readRelease();
    const entries: StatusEntry[] = [];
    for (let offset = 0; offset < data.subjectIds.length; offset += 4) {
      if (!matchesExpectedReader(request, expected)) return null;
      const batch = await Promise.all(
        data.subjectIds
          .slice(offset, offset + 4)
          .map((subjectId) => readSubjectSlotEntry(client, subjectId, authorization, { exposure, signal })),
      );
      for (const { value } of batch) {
        if (!value?.incarnationId || !value.audience || value.subject?.id !== value.subjectId) return null;
        const { subjectId, state, revision, incarnationId, audience, createdAt } = value;
        const { type } = value.subject;
        const stateLabel = libraryStateLabel(release, type, state, locale)?.text;
        entries.push({
          subjectId,
          state,
          revision,
          incarnationId,
          audience,
          createdAt,
          subject: subjectOf({ ...value.subject, cover: null }),
          ...(stateLabel && { stateLabel }),
          stateOptions: libraryStateOptions(release, type, locale),
        });
      }
    }
    return matchesExpectedReader(request, expected) ? entries : null;
  });
