import {
  CollectionDesignationError,
  putCollectionDesignation,
  readCollectionDesignation,
  type CollectionDesignation,
  type CollectionDesignationChange,
} from '@rezics/client/collection-designation';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, requestLocale, type SessionEnv } from '../../kernel/client';
import { contentMediaFailure } from '../../media/content-failure';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';

export type DesignationTarget = { source: 'subjects' | 'collections'; id: string; viewer: string | null };
type Change = DesignationTarget & { key: string; change: CollectionDesignationChange };
type Result = { ok: true; value: CollectionDesignation } | { ok: false; status: number };

function target(input: DesignationTarget): DesignationTarget {
  if (
    (input?.source !== 'subjects' && input?.source !== 'collections') ||
    typeof input.id !== 'string' ||
    !/^[a-z0-9-]{1,128}$/i.test(input.id) ||
    (input.viewer !== null && (typeof input.viewer !== 'string' || !input.viewer || input.viewer.length > 128))
  )
    throw new Error('Invalid designation target');
  return { source: input.source, id: input.id, viewer: input.viewer };
}

async function run(input: DesignationTarget | Change): Promise<Result> {
  setResponseHeader('cache-control', 'private, no-store');
  try {
    const request = getRequest();
    let credential: string | undefined;
    if (input.viewer) {
      const stale = await prepareSession(request, env as Partial<SessionEnv>);
      credential = viewerCredential(request) ?? undefined;
      if (stale || !credential || sessionSubject(request) !== input.viewer) return { ok: false, status: 403 };
    }
    const client = kernelClient(requestLocale(), credential);
    const value =
      'change' in input
        ? await putCollectionDesignation(client, input.source, input.id, input.change, input.key, request.signal)
        : await readCollectionDesignation(client, input.source, input.id, request.signal);
    return { ok: true, value };
  } catch (error) {
    return {
      ok: false,
      status: error instanceof CollectionDesignationError ? error.status : (contentMediaFailure(error)?.status ?? 0),
    };
  }
}

export const getDesignation = createServerFn({ method: 'GET' })
  .validator(target)
  .handler(({ data }) => run(data));

export const saveDesignation = createServerFn({ method: 'POST' })
  .validator((input: Change): Change => {
    const address = target(input);
    if (!address.viewer || typeof input.key !== 'string' || !input.key || input.key.length > 128)
      throw new Error('Invalid designation command');
    return { ...address, key: input.key, change: input.change };
  })
  .handler(({ data }) => run(data));
