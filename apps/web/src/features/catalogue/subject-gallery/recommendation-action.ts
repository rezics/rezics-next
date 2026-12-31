import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { recommendationWindows, validRecommendationRequest, type Request } from './recommendation-read';

export const loadRecommendations = createServerFn({ method: 'POST', strict: false })
  .validator((input: Request) => {
    if (!validRecommendationRequest(input)) throw new Error('Invalid video recommendation request');
    return input;
  })
  .handler(async ({ data }) => {
    const { env } = await import('cloudflare:workers');
    const { prepareSession, sessionSubject, viewerCredential } = await import('../../../session/request');
    const { kernelClient } = await import('../../../kernel/client');
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env);
    if ((sessionSubject(request) ?? null) !== data.expectedReader) return null;
    const client = kernelClient(data.locale, viewerCredential(request) ?? undefined);
    return recommendationWindows(client, data, request.signal);
  });
