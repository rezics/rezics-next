import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../../kernel/client';
import type { SessionEnv } from '../../../session/client';
import { requestCsrfToken, sessionSubject } from '../../../session/request';
import {
  asSession,
  fromKernel,
  kernelHeaders,
  refused,
  writeSession,
  type CollectionWriteResult,
} from '../collection-records';
import { createPlanInput, markInput, previewInput, replaceInput } from './contract';

async function prepare(viewer: string) {
  setResponseHeader('Cache-Control', 'private, no-store');
  const request = getRequest();
  const session = await writeSession(request, env as Partial<SessionEnv>);
  if (!asSession(session)) return session;
  const csrf = requestCsrfToken(request);
  if (sessionSubject(request) !== viewer || !csrf || csrf !== request.headers.get('x-csrf-token'))
    return { ok: false, reason: 'unauthorized' } as const;
  return session;
}

async function write(
  viewer: string,
  key: string,
  command: (headers: ReturnType<typeof kernelHeaders>) => Promise<CollectionWriteResult>,
): Promise<CollectionWriteResult> {
  const session = await prepare(viewer);
  if (!asSession(session)) return session;
  try {
    return await command(kernelHeaders(session.authorization, key));
  } catch (error) {
    return refused(error);
  }
}

export const savePlan = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) => v.parse(createPlanInput, input))
  .handler(({ data }) =>
    write(data.viewer, data.idempotencyKey, async (headers) => {
      const result = await kernelClient().collections.post(
        {
          title: data.title,
          description: null,
          visibility: 'private',
          plan: data.plan,
        },
        { headers },
      );
      return fromKernel(result, result.status === 201 ? (result.data?.collection?.id ?? '') : '');
    }),
  );

export const markStep = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) => v.parse(markInput, input))
  .handler(({ data }) =>
    write(data.viewer, data.idempotencyKey, async (headers) => {
      const result = await kernelClient()
        .collections({ collectionId: data.collectionId })
        .members({ memberId: data.memberId })
        .patch(
          {
            readingRevision: data.readingRevision,
            choice: data.choice,
            ...(data.continueAtMemberId ? { continueAtMemberId: data.continueAtMemberId } : {}),
          },
          { headers: { ...headers, 'if-match': '"' + data.revision + '"' } },
        );
      const reading = result.data?.reading;
      return fromKernel(
        result,
        result.data?.member?.id === data.memberId &&
          reading &&
          (!data.continueAtMemberId || reading.currentMemberId === data.continueAtMemberId)
          ? data.memberId
          : '',
      );
    }),
  );

export const previewPlan = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) => v.parse(previewInput, input))
  .handler(async ({ data }) => {
    const session = await prepare(data.viewer);
    if (!asSession(session)) return null;
    const result = await kernelClient().collections['plan-preview'].post(
      { plan: data.plan },
      {
        headers: { authorization: session.authorization },
        fetch: { cache: 'no-store', redirect: 'manual' },
      },
    );
    if (result.error || result.status !== 200 || result.data.members.length !== data.plan.length) return null;
    const members = result.data.members;
    if (
      members.some(({ subjectId, destination }, i) => {
        const expected = data.plan[i]!;
        return (
          subjectId !== expected.subjectId ||
          (destination.state === 'available' &&
            (destination.context !== expected.destination.context ||
              destination.holderId !== expected.destination.holderId ||
              destination.statement !== expected.destination.statement ||
              destination.language !== expected.destination.language ||
              destination.languageStatement !== expected.destination.languageStatement))
        );
      })
    )
      return null;
    return members.map((member) => member.destination);
  });

export const replaceStep = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) => v.parse(replaceInput, input))
  .handler(({ data }) =>
    write(data.viewer, data.idempotencyKey, async (headers) => {
      const result = await kernelClient()
        .collections({ collectionId: data.collectionId })
        .members({ memberId: data.memberId })
        .patch(
          { note: data.note, destination: data.destination },
          { headers: { ...headers, 'if-match': '"' + data.revision + '"' } },
        );
      return fromKernel(result, result.data?.member?.id === data.memberId ? data.memberId : '');
    }),
  );
