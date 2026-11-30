import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { readSubjectSlotSession } from '../library/subject-slot';
import type { SessionEnv } from '../session/client';
import { footprintAddress, footprintScope } from './model';

async function currentIdentity() {
  setResponseHeader('cache-control', 'private, no-store');
  const identity = await readSubjectSlotSession(getRequest(), env as Partial<SessionEnv>);
  return identity.state === 'signed-in' ? identity : undefined;
}

export const readFootprints = createServerFn({ method: 'GET' })
  .validator((value: Record<string, unknown>) => footprintAddress(value ?? {}))
  .handler(async ({ data }) => {
    const identity = await currentIdentity();
    if (!identity) return { kind: 'signed-out' as const };
    const client = kernelClient(undefined, identity.authorization);
    try {
      const scope = {
        ...footprintScope(data),
        ...(data.progressSessionId ? { progressSessionId: data.progressSessionId } : {}),
      };
      const signal = getRequest().signal;
      const [page, totals, providers] = await Promise.all([
        client.footprints.get({
          query: {
            ...scope,
            ...(data.cursor ? { cursor: data.cursor } : {}),
            ...(data.fromDay ? { from: `${data.fromDay}T00:00:00Z` } : {}),
            ...(data.beforeDay ? { before: `${data.beforeDay}T00:00:00Z` } : {}),
          },
          fetch: { signal },
        }),
        client.footprintTotals.get({
          query: {
            ...scope,
            ...(data.fromDay && data.beforeDay ? { fromDay: data.fromDay, beforeDay: data.beforeDay } : {}),
          },
          fetch: { signal },
        }),
        data.targetId
          ? client.footprintProviderTotals.get({
              query: { targetId: data.targetId, ...(data.providerCursor ? { cursor: data.providerCursor } : {}) },
              fetch: { signal },
            })
          : null,
      ]);
      if (page.error || !page.data) return { kind: 'unavailable' as const };
      return {
        kind: 'ready' as const,
        viewer: identity.subject,
        csrfToken: identity.csrfToken,
        page: page.data,
        totals: totals.error ? null : (totals.data ?? null),
        providers: providers && !providers.error ? providers.data : null,
      };
    } catch {
      return { kind: 'unavailable' as const };
    }
  });

type Api = ReturnType<typeof kernelClient>;
export type EntryInput = Parameters<Api['footprints']['post']>[0];
export type ProviderInput = Parameters<Api['footprintProviderTotals']['put']>[0];
type Mutation =
  | { action: 'create'; body: EntryInput }
  | { action: 'replace'; id: string; body: Omit<EntryInput, 'originId'> & { revision: number } }
  | { action: 'retire'; id: string; revision: number }
  | { action: 'put-provider'; body: ProviderInput }
  | { action: 'remove-provider'; id: string };

export const changeFootprint = createServerFn({ method: 'POST' })
  .validator((input: { viewer: string; csrfToken: string; key: string; mutation: Mutation }) => {
    if (
      !input ||
      typeof input.viewer !== 'string' ||
      typeof input.csrfToken !== 'string' ||
      typeof input.key !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(input.key) ||
      !input.mutation ||
      !['create', 'replace', 'retire', 'put-provider', 'remove-provider'].includes(input.mutation.action) ||
      ('id' in input.mutation && !/^[a-f0-9-]{36}$/.test(input.mutation.id))
    )
      throw new Error('Invalid footprint command');
    return input;
  })
  .handler(async ({ data }) => {
    const identity = await currentIdentity();
    if (!identity?.csrfToken || identity.subject !== data.viewer || identity.csrfToken !== data.csrfToken)
      return { saved: false, retryable: false };
    const client = kernelClient(undefined, identity.authorization);
    const headers = { 'idempotency-key': JSON.stringify(data.key) };
    const command = data.mutation;
    try {
      const response = await (() => {
        switch (command.action) {
          case 'create':
            return client.footprints.post(command.body, { headers });
          case 'replace':
            return client.footprints({ id: command.id }).put(command.body, { headers });
          case 'retire':
            return client.footprints({ id: command.id }).$retire.post({ revision: command.revision }, { headers });
          case 'put-provider':
            return client.footprintProviderTotals.put(command.body, { headers });
          case 'remove-provider':
            return client.footprintProviderTotals({ id: command.id }).delete(undefined, { headers });
        }
      })();
      return { saved: !response.error, retryable: response.status >= 500 };
    } catch {
      return { saved: false, retryable: true };
    }
  });

export type FootprintLoad = Awaited<ReturnType<typeof readFootprints>>;
export type FootprintCommand = Mutation;

export const previewSteamTotal = createServerFn({ method: 'POST' })
  .validator((input: { viewer: string; csrfToken: string; targetId: string; steamId: string; appId: string }) => {
    if (
      !input ||
      typeof input.viewer !== 'string' ||
      typeof input.csrfToken !== 'string' ||
      typeof input.targetId !== 'string' ||
      !/^[1-9][0-9]{16,19}$/.test(input.steamId) ||
      !/^[1-9][0-9]{0,9}$/.test(input.appId)
    )
      throw new Error('Invalid Steam lookup');
    return input;
  })
  .handler(async ({ data }): Promise<ProviderInput | null> => {
    const identity = await currentIdentity();
    if (!identity?.csrfToken || identity.subject !== data.viewer || identity.csrfToken !== data.csrfToken) return null;
    const { targetId, steamId, appId } = data;
    try {
      const result = await kernelClient(undefined, identity.authorization).footprintSteamPreview.post(
        {
          targetId,
          steamId,
          appId,
        },
        { fetch: { signal: getRequest().signal } },
      );
      return result.error ? null : result.data;
    } catch {
      return null;
    }
  });
