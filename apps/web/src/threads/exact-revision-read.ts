import { createServerFn } from '@tanstack/react-start';
import { notFound } from '@tanstack/react-router';
import { getRequest, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { reportVerificationConfig } from '../report/verification-config';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import {
  historicalActualMatches,
  historicalReadEnvelope,
  preparedReaderProvenance,
  validateHistoricalReadBinding,
  type HistoricalReadBinding,
  type HistoricalReadEnvelope,
  type HistoricalReadTarget,
} from './historical-reader-provenance';
import { loadExactRevision, type ExactProseRead } from './exact-revision';

const contentId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function proseSelection(input: unknown): ExactProseRead | undefined {
  if (input === undefined || input === true) return input;
  if (
    !input ||
    typeof input !== 'object' ||
    !('subjectId' in input) ||
    typeof input.subjectId !== 'string' ||
    !contentId.test(input.subjectId) ||
    !('language' in input) ||
    typeof input.language !== 'string' ||
    canonicalLanguageKey(input.language) !== input.language
  )
    throw notFound();
  return { subjectId: input.subjectId, language: input.language };
}

export const readExactRevision = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('postId' in input) ||
      typeof input.postId !== 'string' ||
      !contentId.test(input.postId) ||
      !('revisionId' in input) ||
      typeof input.revisionId !== 'string' ||
      !contentId.test(input.revisionId) ||
      !('locale' in input) ||
      typeof input.locale !== 'string' ||
      input.locale.length < 1 ||
      input.locale.length > 64 ||
      !('credentialMode' in input) ||
      (input.credentialMode !== 'anonymous' && input.credentialMode !== 'session')
    )
      throw notFound();
    const target: HistoricalReadTarget = {
      kind: 'exact-revision' as const,
      postId: input.postId,
      revisionId: input.revisionId,
      locale: input.locale,
      credentialMode: input.credentialMode,
    };
    const binding = validateHistoricalReadBinding('binding' in input ? input.binding : undefined, target);
    if (!binding) throw notFound();
    const prose = proseSelection('prose' in input ? input.prose : undefined);
    const compareReply = 'compareReply' in input && input.compareReply === true;
    if (compareReply && prose) throw notFound();
    return { ...target, binding, ...(prose ? { prose } : {}), ...(compareReply && { compareReply: true as const }) };
  })
  .handler(async ({ data }): Promise<HistoricalReadEnvelope<Awaited<ReturnType<typeof loadExactRevision>>>> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    let authorization: string | null = null;
    let subject: string | undefined;
    if (data.credentialMode === 'session') {
      try {
        await prepareSession(request, env as Partial<SessionEnv>);
        authorization = viewerCredential(request);
        subject = sessionSubject(request);
      } catch {
        authorization = null;
        subject = undefined;
      }
    }
    const client = kernelClient();
    const binding = data.binding as HistoricalReadBinding;
    const reader = preparedReaderProvenance(authorization, subject);
    const { postId, revisionId } = data;
    const page =
      data.compareReply && (reader.credentialMode !== data.credentialMode || !historicalActualMatches(binding, reader))
        ? { state: 'unavailable' as const, status: 404 }
        : await loadExactRevision(
            client,
            { postId, revisionId },
            authorization,
            data.prose,
            data.compareReply ? request.signal : undefined,
          );
    if (page.state === 'unavailable' || page.state === 'problem') setResponseStatus(page.status);
    if (page.state === 'ready' && page.revision.visibility === 'published')
      page.verification = reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]);
    return historicalReadEnvelope(binding, reader, page);
  });
