import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { safeParse } from 'valibot';
import { configuredKernelOrigin } from '../kernel/client';
import { readAdmittedResult } from '../kernel/exposure';
import { recordPageReadCacheControl } from '../security/page-cache';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import {
  spatialAnnotationPage,
  spatialAnnotationSearch,
  type SpatialAnnotationSearch,
  type SpatialAnnotationsLoad,
} from './spatial-model';

export type { SpatialAnnotationsLoad };

export function loadSpatialAnnotations(search: SpatialAnnotationSearch, preload: boolean, signal: AbortSignal) {
  return preload ? { kind: 'loading' as const } : readSpatialAnnotations({ data: search, signal });
}

const readSpatialAnnotations = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Invalid annotation address');
    return spatialAnnotationSearch(input as Record<string, unknown>);
  })
  .handler(async ({ data }): Promise<SpatialAnnotationsLoad> => {
    const request = getRequest();
    const cacheControl = 'private, no-store';
    setResponseHeader('cache-control', cacheControl);
    recordPageReadCacheControl(request, cacheControl);
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
      const viewer = sessionSubject(request);
      const authorization = viewerCredential(request);
      const csrfToken = requestCsrfToken(request);
      if (!viewer || !authorization) return { kind: 'denied' };

      if (!data.frameId && !data.postId) {
        const access = await readAdmittedResult(authorization);
        if (access.state === 'unavailable') return { kind: 'unavailable' };
        return access.state === 'ready' && access.admitted.includes('geo_read')
          ? { kind: 'ready', viewer, csrfToken, page: null }
          : { kind: 'denied' };
      }

      const origin = configuredKernelOrigin();
      if (!origin) return { kind: 'unavailable' };
      const url = new URL('/v1/geo/annotations', origin);
      const query = new URLSearchParams({ limit: '10' });
      if (data.frameId) query.set('frameId', data.frameId);
      if (data.sourceKind && data.postId) {
        query.set('sourceKind', data.sourceKind);
        query.set('postId', data.postId);
      }
      if (data.cursor) query.set('cursor', data.cursor);
      url.search = query.toString();

      const response = await fetch(url, {
        headers: { authorization },
        cache: 'no-store',
        redirect: 'manual',
        signal: request.signal,
      });
      if (response.status === 401 || response.status === 403) return { kind: 'denied' };
      if (response.status === 404) return { kind: 'ready', viewer, csrfToken, page: { items: [], next: null } };
      if (!response.ok) return { kind: 'unavailable' };
      const page = safeParse(spatialAnnotationPage, await response.json());
      return page.success ? { kind: 'ready', viewer, csrfToken, page: page.output } : { kind: 'unavailable' };
    } catch {
      return { kind: 'unavailable' };
    }
  });
