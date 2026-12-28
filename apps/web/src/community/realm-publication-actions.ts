import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, requestLocale } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { changePublication, type PublicationChange, type PublicationOutcome } from './publication-controls';
import { idempotencyKeyPattern, validateAddress, validateRealm } from './realm-action-input';
import { readPublicationPreparation } from './realm-publication-preparation';
import { setupReadPreparation } from './realm-setup-session.server';

/** Resolve a local Realm address to one canonical publication destination, never to a URL to fetch. */
export const resolveBookPublicationRealmAddress = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    const { address } = validateAddress(input);
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(address)) throw notFound();
    return { address: address.toLowerCase() };
  })
  .handler(
    async ({
      data,
    }): Promise<{ kind: 'ready'; realmId: string; reader: string } | { kind: 'denied' | 'unavailable' }> => {
      const { authorization, reader, request } = await setupReadPreparation();
      if (!authorization || reader.kind !== 'session') return { kind: 'denied' };
      const denied = (status: number) => [401, 403, 404].includes(status);
      const options = { headers: { authorization }, fetch: { signal: request.signal, cache: 'no-store' as const } };
      try {
        const client = kernelClient();
        const address = await client.realmAddresses(data).get(options);
        if (address.error || !address.data) return { kind: denied(address.status) ? 'denied' : 'unavailable' };
        const { realmId } = address.data;
        if (!idempotencyKeyPattern.test(realmId)) return { kind: 'denied' };
        return { kind: 'ready', realmId, reader: reader.subject };
      } catch {
        return { kind: 'unavailable' };
      }
    },
  );

/** Selected work inspection uses the same private session transport as the existing commands. */
export const readRealmPublicationPreparation = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    const { realmId } = validateRealm(input);
    if (
      !input ||
      typeof input !== 'object' ||
      !('subjectId' in input) ||
      typeof input.subjectId !== 'string' ||
      !idempotencyKeyPattern.test(input.subjectId)
    )
      throw new Error('Invalid Realm publication selection');
    return { realmId, subjectId: input.subjectId };
  })
  .handler(async ({ data }) => {
    const prepared = await setupReadPreparation();
    return readPublicationPreparation(
      kernelClient(requestLocale(prepared.request)),
      prepared.authorization,
      data,
      prepared.request.signal,
    );
  });

export const changeRealmPublication = createServerFn({ method: 'POST' })
  .validator((input: unknown): PublicationChange => {
    const { realmId } = validateRealm(input);
    if (
      !input ||
      typeof input !== 'object' ||
      !('subjectId' in input) ||
      typeof input.subjectId !== 'string' ||
      !idempotencyKeyPattern.test(input.subjectId) ||
      !('action' in input) ||
      (input.action !== 'publish' && input.action !== 'withdraw' && input.action !== 'reject') ||
      !('idempotencyKey' in input) ||
      typeof input.idempotencyKey !== 'string' ||
      !idempotencyKeyPattern.test(input.idempotencyKey) ||
      ('href' in input && typeof input.href !== 'string') ||
      ('ifMatch' in input && input.ifMatch !== null && typeof input.ifMatch !== 'string') ||
      ('expectedHead' in input &&
        input.expectedHead !== undefined &&
        (typeof input.expectedHead !== 'string' || !idempotencyKeyPattern.test(input.expectedHead)))
    )
      throw new Error('Invalid Realm publication request');
    return {
      realmId,
      subjectId: input.subjectId,
      action: input.action,
      idempotencyKey: input.idempotencyKey,
      ...('href' in input && typeof input.href === 'string' ? { href: input.href } : {}),
      ...('ifMatch' in input && (typeof input.ifMatch === 'string' || input.ifMatch === null)
        ? { ifMatch: input.ifMatch }
        : {}),
      ...('expectedHead' in input && typeof input.expectedHead === 'string'
        ? { expectedHead: input.expectedHead }
        : {}),
    };
  })
  .handler(async ({ data }): Promise<PublicationOutcome> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    return changePublication(kernelClient(), viewerCredential(request), data);
  });
