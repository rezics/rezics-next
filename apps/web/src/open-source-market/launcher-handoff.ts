import { isLauncherBuildPin, launcherReleaseActivationHref } from '@rezics/launcher-contract';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { SessionEnv } from '../session/client';
import { launcherReleaseRef } from './project-release-data';

type HandoffInput = {
  viewer: string;
  subjectId: string;
  packageId: string;
  releaseId: string;
  version: string;
  build?: string;
};
type HandoffResult = { state: 'ready'; href: string } | { state: 'unavailable' };
const subjectPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\s\S])/u;
const unavailable = { state: 'unavailable' } as const;

export const prepareLauncherHandoff = createServerFn({ method: 'POST' })
  .validator((input: HandoffInput): HandoffInput => {
    if (
      !input ||
      typeof input.viewer !== 'string' ||
      !input.viewer ||
      input.viewer.length > 256 ||
      typeof input.subjectId !== 'string' ||
      !subjectPattern.test(input.subjectId) ||
      !launcherReleaseRef(input.packageId, input.releaseId) ||
      ('build' in input && !isLauncherBuildPin(input.build)) ||
      typeof input.version !== 'string' ||
      !input.version.length ||
      input.version.length > 128
    ) {
      throw new Error('Invalid release handoff.');
    }
    return input;
  })
  .handler(async ({ data }): Promise<HandoffResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    if (request.headers.has('authorization')) return unavailable;
    try {
      const { env } = await import('cloudflare:workers');
      const { configuredKernelOrigin } = await import('../kernel/client');
      const { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } = await import('../session/request');
      const { viewer, subjectId, packageId, releaseId, version, build } = data;
      if (await prepareSession(request, env as Partial<SessionEnv>)) return unavailable;
      const csrf = requestCsrfToken(request);
      const authorization = viewerCredential(request);
      const origin = configuredKernelOrigin();
      if (!origin || !authorization || !csrf || csrf !== request.headers.get('x-csrf-token')) return unavailable;
      if (sessionSubject(request) !== viewer) return unavailable;

      const base = origin.replace(/\/$/u, '');
      const response = await fetch(
        `${base}/v1/launcher/packages/${encodeURIComponent(packageId)}/releases/${encodeURIComponent(releaseId)}/handoff`,
        {
          method: 'POST',
          headers: { authorization, 'content-type': 'application/json' },
          body: JSON.stringify({ subjectId, version }),
          cache: 'no-store',
          redirect: 'manual',
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(5_000)]),
        },
      );
      if (response.status !== 200 || response.redirected) {
        await response.body?.cancel();
        return unavailable;
      }
      const { ticket }: { ticket?: unknown } = await response.json();
      if (typeof ticket !== 'string') return unavailable;
      const href = launcherReleaseActivationHref({ subjectId, packageId, releaseId, ticket, ...(build && { build }) });
      return href ? { state: 'ready', href } : unavailable;
    } catch {
      return unavailable;
    }
  });
