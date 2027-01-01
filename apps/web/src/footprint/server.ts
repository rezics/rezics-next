import { runDifferences } from './run-differences';
import { parseRun, targetPattern, type Run } from './launcher-file';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { configured, type SessionEnv } from '../session/client';
import { selectSiteSession } from '../session/cookies';
import { footprintAddress, footprintScope, type FootprintAddress } from './model';

async function currentSession() {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const sessionEnv = env as Partial<SessionEnv>;
  if (!configured(sessionEnv)) return { status: 'unconfigured' } as const;
  const site = selectSiteSession(request, sessionEnv);
  if (site.status !== 'selected') return site;
  try {
    const credential = await sessionEnv.SESSIONS.get(sessionEnv.SESSIONS.idFromName(site.name)).credential();
    if (credential.status === 'active' || credential.status === 'absent') return credential;
  } catch {
    // A failed lookup leaves the same uncertainty as a store reporting an outage.
  }
  return { status: 'unavailable' } as const;
}

async function currentIdentity() {
  const identity = await currentSession();
  return identity.status === 'active' ? identity : undefined;
}

function footprintClient(reader: { status: 'active'; accessToken: string }) {
  return kernelClient(undefined, `Bearer ${reader.accessToken}`);
}

function footprintRead(value: Record<string, unknown>): FootprintAddress & { runTimeline?: true } {
  const address = footprintAddress(value ?? {});
  // URL search values are strings or repeated strings. Only the Launcher preview sends this boolean.
  if (value?.runTimeline !== true) return address;
  if (
    !address.targetId ||
    !targetPattern.test(address.targetId) ||
    address.cursor !== value.cursor ||
    Object.keys(value).some((key) => key !== 'runTimeline' && key !== 'targetId' && key !== 'cursor')
  )
    throw new Error('Invalid run timeline');
  return { targetId: address.targetId, cursor: address.cursor, runTimeline: true };
}

export const readFootprints = createServerFn({ method: 'GET' })
  .validator(footprintRead)
  .handler(async ({ data }) => {
    const identity = await currentSession();
    if (identity.status === 'absent') return { kind: 'signed-out' as const };
    if (identity.status !== 'active') return { kind: 'unavailable' as const };
    const client = footprintClient(identity);
    try {
      const scope = {
        ...footprintScope(data),
        ...(data.progressSessionId ? { progressSessionId: data.progressSessionId } : {}),
      };
      const signal = getRequest().signal;
      signal.throwIfAborted();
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
        data.runTimeline
          ? null
          : client.footprintTotals.get({
              query: {
                ...scope,
                ...(data.fromDay && data.beforeDay ? { fromDay: data.fromDay, beforeDay: data.beforeDay } : {}),
              },
              fetch: { signal },
            }),
        !data.runTimeline && data.targetId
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
        csrfToken: identity.csrfToken as string | null,
        page: page.data,
        totals: !totals || totals.error ? null : (totals.data ?? null),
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
  | { action: 'remove-provider'; id: string; observedAt: string };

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
    const client = footprintClient(identity);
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
            return client.footprintProviderTotals({ id: command.id }).delete(undefined, {
              headers,
              query: { observedAt: command.observedAt },
            });
        }
      })();
      return {
        saved: !response.error,
        retryable: response.status >= 500,
        stale: command.action === 'remove-provider' && response.status === 409,
      };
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
      const result = await footprintClient(identity).footprintSteamPreview.post(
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

type ImportOwner = { viewer: string; csrfToken: string };
export const launcherTitles = createServerFn({ method: 'POST' })
  .validator((data: ImportOwner & { ids: string[] }) => {
    if (
      !Array.isArray(data.ids) ||
      data.ids.length > 6 ||
      data.ids.some((id) => typeof id !== 'string' || !targetPattern.test(id))
    )
      throw new Error('Invalid targets');
    return data;
  })
  .handler(async ({ data }) => {
    const identity = await currentIdentity();
    if (!identity?.csrfToken || identity.subject !== data.viewer || identity.csrfToken !== data.csrfToken) return null;
    const client = footprintClient(identity);
    const signal = getRequest().signal;
    return Promise.all(
      data.ids.map(async (id) => {
        try {
          const { data: read, error } = await client.subjects({ id }).get({ fetch: { redirect: 'manual', signal } });
          if (error || read?.subject.id !== id || read.summary?.id !== id) return null;
          return read.summary.label?.value.trim().slice(0, 240) || null;
        } catch {
          return null;
        }
      }),
    );
  });

type ImportResult =
  | { state: 'verified' | 'changed' | 'missing'; id: string }
  | { state: 'retry'; id?: string }
  | { state: 'refused' };

async function readAcknowledged(client: Api, id: string, signal: AbortSignal) {
  try {
    const result = await client.footprints({ id }).get({ fetch: { signal, redirect: 'manual', cache: 'no-store' } });
    if (result.status === 404) return { kind: 'missing' as const };
    if (result.status !== 200 || result.error || result.data?.record?.id !== id) return null;
    return { kind: 'ready' as const, record: result.data.record, titles: result.data.titles };
  } catch {
    return null;
  }
}

export const readLauncherRecord = createServerFn({ method: 'GET' })
  .validator((data: { id: string; viewer: string }) => {
    if (!data || typeof data.viewer !== 'string' || typeof data.id !== 'string' || !targetPattern.test(data.id))
      throw new Error('Invalid record');
    return { id: data.id, viewer: data.viewer };
  })
  .handler(async ({ data }) => {
    const request = getRequest();
    const identity = await currentIdentity();
    if (
      !identity?.csrfToken ||
      identity.subject !== data.viewer ||
      identity.csrfToken !== request.headers.get('x-csrf-token')
    )
      return null;
    return readAcknowledged(footprintClient(identity), data.id, request.signal);
  });

export const importLauncherRun = createServerFn({ method: 'POST' })
  .validator((data: ImportOwner & { run: Run; deviceId?: string; softwareId?: string }) => {
    const run = parseRun(data.run);
    if (
      typeof run === 'string' ||
      [data.deviceId, data.softwareId].some(
        (id) => id !== undefined && (typeof id !== 'string' || !targetPattern.test(id)),
      )
    )
      throw new Error('Invalid activity');
    return { ...data, run };
  })
  .handler(async ({ data }): Promise<ImportResult> => {
    const identity = await currentSession();
    // A failed credential read cannot settle an earlier attempt or invalidate its acknowledgement.
    if (identity.status === 'unavailable') return { state: 'retry' };
    if (
      identity.status !== 'active' ||
      !identity.csrfToken ||
      identity.subject !== data.viewer ||
      identity.csrfToken !== data.csrfToken
    )
      return { state: 'refused' };
    const client = footprintClient(identity);
    const { run, deviceId, softwareId } = data;
    const signal = getRequest().signal;
    try {
      const result = await client.footprints.post(
        { ...run, ...(deviceId && { deviceId }), ...(softwareId && { softwareId }) },
        { headers: { 'idempotency-key': JSON.stringify(run.originId) }, fetch: { signal } },
      );
      if (result.error)
        return result.status >= 500 || result.status === 429 ? { state: 'retry' } : { state: 'refused' };
      const id = result.data?.id;
      if (result.status !== 201 || !id || !targetPattern.test(id)) return { state: 'retry' };
      // An origin can already exist, or the receipt can outlive an edit or removal.
      const current = await readAcknowledged(client, id, signal);
      if (!current) return { state: 'retry', id };
      if (current.kind === 'missing') return { state: 'missing', id };
      return { state: runDifferences(data, current.record).length ? 'changed' : 'verified', id };
    } catch {
      return { state: 'retry' };
    }
  });
