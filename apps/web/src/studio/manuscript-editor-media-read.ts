import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { DOCUMENT_MEDIA_LIMIT } from '../threads/document-media-limit';
import { hostedDocumentTarget, hostedId, hostedOwnerViewer, sameHostedViewer } from './hosted-contract';

const input = v.strictObject({
  expectedViewer: hostedOwnerViewer,
  target: hostedDocumentTarget,
  ids: v.pipe(v.array(hostedId), v.minLength(1), v.maxLength(DOCUMENT_MEDIA_LIMIT)),
});

export const readManuscriptImages = createServerFn({ method: 'GET' })
  .validator((raw: unknown) => v.parse(input, raw))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const { prepareSession, sessionSubject, viewerCredential } = await import('../session/request');
    const { kernelClient, hasKernelOrigin } = await import('../kernel/client');
    const { manuscriptSessionViewer } = await import('./manuscript-native');
    const { loadManuscriptDocumentMedia } = await import('../threads/document-media');
    await prepareSession(request, env);
    const credential = viewerCredential(request);
    if (!credential || !hasKernelOrigin()) return [];
    const viewer = manuscriptSessionViewer(sessionSubject(request), credential);
    if (!viewer || !sameHostedViewer(viewer, data.expectedViewer)) return [];
    const client = kernelClient(undefined, credential);
    const result = await loadManuscriptDocumentMedia(client, data.ids, data.target, credential, request.signal);
    return result.kind === 'ready' ? [...result.images.values()] : [];
  });
