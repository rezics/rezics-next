import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import type { SessionEnv } from '../session/client';

const authoringFeature = v.picklist(['studio_device_drafts', 'studio_book_import']);
const admissionRequest = v.strictObject({
  accountId: v.pipe(v.string(), v.uuid()),
  feature: authoringFeature,
});
export type StudioAuthoringFeature = v.InferOutput<typeof authoringFeature>;
export type StudioAuthoringAdmission = 'available' | 'denied' | 'unavailable';

export const studioAuthoringGrant = createServerOnlyFn(
  async (credential: string, feature: StudioAuthoringFeature): Promise<StudioAuthoringAdmission> => {
    const { readAdmittedResult } = await import('../kernel/exposure');
    const result = await readAdmittedResult(credential, feature);
    if (result.state === 'unavailable') return 'unavailable';
    return result.state === 'ready' && result.admitted.includes(feature) ? 'available' : 'denied';
  },
);

export const readStudioAuthoringAdmission = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(admissionRequest, input))
  .handler(async ({ data }): Promise<StudioAuthoringAdmission> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      const { env } = await import('cloudflare:workers');
      const { prepareSession, sessionSubject, viewerCredential } = await import('../session/request');
      await prepareSession(request, env as Partial<SessionEnv>);
      const credential = viewerCredential(request);
      if (!credential || sessionSubject(request) !== data.accountId) return 'denied';
      return await studioAuthoringGrant(credential, data.feature);
    } catch {
      return 'unavailable';
    }
  });
