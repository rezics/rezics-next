import {
  readReadingSignals,
  readReadingFeedback,
  putReadingFeedback,
  removeReadingFeedback,
  ReadingSignalsError,
} from '@rezics/client/reading-signals';
import {
  ReadingFeedbackChangeSchema,
  type ReadingFeedbackChange,
  type OwnReadingFeedback,
  type ReadingSignals,
} from '@rezics/operations/reading-signals';
import { Value } from 'typebox/value';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { routedId } from '../../accounts/identity-lookup';
import { boundViewer } from '../../accounts/profile-editor/request';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { requestCsrfToken } from '../../session/request';

export type FeedbackFailure = 'changed' | 'uncertain' | 'failed' | 'blocked';
type Result<T> = { ok: true; value: T } | { ok: false; code: FeedbackFailure };
const id = v.custom<string>(routedId);
const key = v.pipe(v.string(), v.uuid());
const edit = v.variant('kind', [
  v.strictObject({ kind: v.literal('get') }),
  v.strictObject({
    kind: v.literal('put'),
    key,
    input: v.custom<ReadingFeedbackChange>((value) => Value.Check(ReadingFeedbackChangeSchema, value)),
  }),
  v.strictObject({ kind: v.literal('delete'), key, revision: id }),
]);

export const readingSignalsSummary = createServerFn({ method: 'POST', strict: false })
  .validator((raw: unknown) => v.parse(v.strictObject({ subjectId: id }), raw))
  .handler(async ({ data }): Promise<ReadingSignals> => {
    setResponseHeader('cache-control', 'private, no-store');
    return readReadingSignals(kernelClient(), data.subjectId, getRequest().signal);
  });

// Keep the viewer, conditional revision and answers out of URLs and persisted query state.
export const readingFeedbackCommand = createServerFn({ method: 'POST', strict: false })
  .validator((raw: unknown) => v.parse(v.strictObject({ viewer: id, subjectId: id, edit }), raw))
  .handler(async ({ data }): Promise<Result<OwnReadingFeedback | null>> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const credential = await boundViewer(request, env as Partial<SessionEnv>, data.viewer);
    const csrf = requestCsrfToken(request);
    if (!credential || !csrf || csrf !== request.headers.get('x-csrf-token')) return { ok: false, code: 'blocked' };
    const client = kernelClient(undefined, credential);
    const { edit, subjectId } = data;
    let committed = false;
    try {
      let expected: string | null | undefined;
      if (edit.kind === 'put') {
        expected = (await putReadingFeedback(client, subjectId, edit.input, edit.key, request.signal)).revision;
        committed = true;
      } else if (edit.kind === 'delete') {
        await removeReadingFeedback(client, subjectId, edit.revision, edit.key, request.signal);
        committed = true;
        expected = null;
      }
      const item = await readReadingFeedback(client, subjectId, request.signal);
      if (expected !== undefined && (item?.revision ?? null) !== expected) return { ok: false, code: 'changed' };
      return { ok: true, value: item };
    } catch (error) {
      if (committed) return { ok: false, code: 'uncertain' };
      const status = error instanceof ReadingSignalsError ? error.status : 0;
      if (status === 409 || status === 410) return { ok: false, code: 'changed' };
      if (status === 401 || status === 403 || status === 404) return { ok: false, code: 'blocked' };
      return { ok: false, code: edit.kind === 'get' ? 'failed' : 'uncertain' };
    }
  });
