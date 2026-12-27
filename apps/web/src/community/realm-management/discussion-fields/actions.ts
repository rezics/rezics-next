import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, requestLocale } from '../../../kernel/client';
import type { SessionEnv } from '../../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../../session/request';
import { classificationTypeLabels } from '../../realm-community/linked-subject-type-labels';
import { command, loadPolicy, savePolicy, target, type ReadResult, type WriteResult } from './transport';

async function managerClient(request: Request, subject: string) {
  setResponseHeader('cache-control', 'private, no-store');
  if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
  const credential = viewerCredential(request);
  return credential && sessionSubject(request) === subject ? kernelClient(undefined, credential) : null;
}

export const readDiscussionFields = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(target, input))
  .handler(async ({ data }): Promise<ReadResult> => {
    const request = getRequest();
    const client = await managerClient(request, data.subject);
    if (!client) return { kind: 'denied' };
    const read = await loadPolicy(client, data.realmId, request.signal);
    if (read.kind !== 'ready') return read;
    const locale = requestLocale(request) ?? 'en';
    const typeLabels = await classificationTypeLabels(read.policy, locale, request.signal, 'editor');
    return { kind: 'ready', policy: { ...read.policy, typeLabels } };
  });

export const writeDiscussionFields = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(command, input))
  .handler(async ({ data }): Promise<WriteResult> => {
    const client = await managerClient(getRequest(), data.subject);
    return client ? savePolicy(client, data) : { kind: 'denied' };
  });
