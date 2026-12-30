import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { readPageAuthors } from '../identity/read';
import { kernelClient, type SessionEnv } from '../kernel/client';
import { accountSelector, resolveAccount } from './identity-lookup';
import { readWithin } from './management/read-deadline';
import { routedId } from './reference';
import { boundViewer, readBoundViewer } from './profile-editor/request';
import type { AccountIdentity as AccountChoice } from './reference';

export type { AccountChoice };

/** Keep an account's privacy exceptions out of browser URLs. Only return public labels. */
export const readAccountChoices = createServerFn({ method: 'POST' })
  .validator(({ viewer, ids }: { viewer: string; ids: string[] }) => {
    if (!routedId(viewer) || !Array.isArray(ids) || !ids.length || ids.length > 64 || !ids.every(routedId))
      throw new Error('Invalid account list');
    return { viewer, ids };
  })
  .handler(async ({ data }): Promise<AccountChoice[]> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (!(await readBoundViewer(request, env as Partial<SessionEnv>, data.viewer))) throw new Error('Account changed');
    const accounts = await readWithin((signal) => readPageAuthors(kernelClient(), data.ids, signal), request.signal);
    return data.ids.flatMap((id) => {
      const account = accounts?.[id];
      if (account?.state !== 'active') return [];
      const { kind, displayName, handle } = account;
      return [{ id, kind, displayName, handle }];
    });
  });

// A public identity is only a selection. Each grant still checks its own audience and authority.
export const findAccountChoice = createServerFn({ method: 'GET' })
  .validator(({ viewer, input }: { viewer: string | null; input: string }) => {
    if ((viewer !== null && !routedId(viewer)) || typeof input !== 'string' || input.length > 65)
      throw new Error('Invalid account lookup');
    const query = accountSelector(input);
    if (!query) throw new Error('Invalid account selector');
    return { viewer, query };
  })
  .handler(async ({ data }): Promise<AccountChoice | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const authorization = data.viewer ? await boundViewer(request, env as Partial<SessionEnv>, data.viewer) : undefined;
    if (data.viewer && !authorization) throw new Error('Account changed');
    const account = await resolveAccount(kernelClient(), authorization ?? undefined, data.query, request.signal);
    if (account?.state !== 'active') return null;
    const { id, kind, displayName, handle } = account;
    return { id, kind, displayName, handle };
  });
