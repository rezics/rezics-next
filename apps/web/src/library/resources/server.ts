import { createLibraryReader, LibraryRequestError } from '@rezics/client';
import { isLibraryId, isLibraryQuery, isLibraryScope, isLibraryWrite } from '@rezics/library-contract';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { hasKernelOrigin, kernelClient, type SessionEnv } from '../../kernel/client';
import { directKernelFetch } from '../../kernel/direct-fetch';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../../session/expected-reader';
import type { Reply, Request, Team } from './operations';

function valid(request: Request) {
  switch (request?.op) {
    case 'find':
      return isLibraryQuery(request.query) && request.query.scope !== 'local';
    case 'get':
      return isLibraryScope(request.scope) && request.scope !== 'local' && isLibraryId(request.id);
    case 'save':
      return isLibraryWrite(request.change) && request.change.scope !== 'local';
    case 'teams':
      return (
        request.cursor === undefined ||
        (typeof request.cursor === 'string' && request.cursor.length > 0 && request.cursor.length <= 4096)
      );
    case 'team':
      return typeof request.id === 'string' && isLibraryScope(`organization:${request.id}`);
  }
}

function team({ id, displayName, handle }: Omit<Team, 'owner'>, role: string | null): Team {
  return { id, displayName, handle, owner: role === 'owner' };
}

// Private search, credentials and drafts never belong in the browser URL.
export const resourceRequest = createServerFn({ method: 'POST' })
  .validator((input: ExpectedReader & { request: Request }) => {
    if (!validExpectedReader(input) || !valid(input.request)) throw new Error('Invalid Library request');
    return input;
  })
  .handler(async ({ data }): Promise<Reply> => {
    setResponseHeader('cache-control', 'private, no-store');
    const req = getRequest();
    const unavailable = { op: 'failed', status: 503 } as const;
    try {
      if (!hasKernelOrigin()) return unavailable;
      const authorization = await prepareExpectedReader(req, env as Partial<SessionEnv>, data);
      if (!authorization) return { op: 'failed', status: 401 };
      const client = kernelClient(undefined, authorization, directKernelFetch);
      const reader = createLibraryReader(client, data.expectedReader, req.signal);
      const request = data.request;
      const fetch = { signal: req.signal };
      switch (request.op) {
        case 'find':
          return { op: 'find', value: await reader.find(request.query) };
        case 'get':
          return { op: 'get', value: await reader.get(request.scope, request.id) };
        case 'save':
          return { op: 'save', value: await reader.save(request.change) };
        case 'teams': {
          const { data: inventory, status } = await client.me.managedAccounts.get({
            query: request.cursor ? { organizationsCursor: request.cursor } : {},
            fetch,
          });
          if (status === 401) return { op: 'failed', status };
          if (status === 400) return { op: 'failed', status };
          if (
            status !== 200 ||
            !inventory ||
            inventory.viewer.account.id !== data.expectedReader ||
            inventory.viewer.account.kind !== 'actor' ||
            inventory.account.id !== data.expectedReader ||
            inventory.organizations.state !== 'ready'
          )
            return unavailable;
          const { items, next } = inventory.organizations;
          return {
            op: 'teams',
            value: {
              items: items
                .filter((item) => item.account.kind === 'organization' && item.navigation.state === 'admitted')
                .map((item) => team(item.account, item.role)),
              next,
            },
          };
        }
        case 'team': {
          // This supplies only the label and edit affordance. Library checks membership on every call.
          const { data: detail, status } = await client.accounts({ accountId: request.id }).management.get({
            query: {},
            fetch,
          });
          if (status === 401) return { op: 'failed', status };
          if (status !== 200 || !detail || detail.account.id !== request.id || detail.account.kind !== 'organization')
            return unavailable;
          if (!detail.role) return { op: 'failed', status: 403 };
          return { op: 'team', value: team(detail.account, detail.role) };
        }
      }
    } catch (error) {
      return error instanceof LibraryRequestError ? { op: 'failed', status: error.status } : unavailable;
    }
  });
