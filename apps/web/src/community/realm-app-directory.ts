import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { nativeTestTransport, type SessionEnv } from '../session/client';
import { fetchRealmApps, realmAppQuery, type RealmAppPage, type RealmAppQuery } from './realm-app-directory-data';

export const resolveRealmApps = createServerOnlyFn(
  async (input: RealmAppQuery, signal?: AbortSignal): Promise<RealmAppPage> => {
    const bindings = env as Partial<SessionEnv>;
    const timeout = AbortSignal.timeout(5000);
    return fetchRealmApps(
      input,
      bindings.AUTH_ISSUER,
      signal ? AbortSignal.any([signal, timeout]) : timeout,
      async (request) => {
        const url = new URL(request.url);
        const loopback = nativeTestTransport(bindings, url);
        if (!loopback) return fetch(request);
        return fetch(new Request(new URL(url.pathname + url.search, loopback), request));
      },
    );
  },
);

export const readRealmApps = createServerFn({ method: 'GET' })
  .validator(realmAppQuery)
  .handler(async ({ data }): Promise<RealmAppPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    return resolveRealmApps(data, getRequest().signal);
  });
