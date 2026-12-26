import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, type SessionEnv } from '../kernel/client';
import { accountSelector, resolveAccount, routedId } from './identity-lookup';
import { boundViewer } from './profile-editor/request';

export type AccountChoice = {
  id: string;
  kind: 'actor' | 'organization';
  displayName: string | null;
  handle: string | null;
};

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
