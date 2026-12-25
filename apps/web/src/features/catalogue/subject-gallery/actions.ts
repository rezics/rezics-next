import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { canonicalMediaId } from '../subject-artwork/read';
import { artworkType, videoType } from './model';
import { memberDelivery, type GalleryDelivery, type MemberRequest } from './delivery';

type Input = MemberRequest & { locale: string; expectedReader: string | null };

/** One selected work only. The source's existing related map admits the destination independently. */
export const loadGalleryMember = createServerFn({ method: 'POST', strict: false })
  .validator((input: Input) => {
    if (
      !input ||
      !canonicalMediaId(input.id) ||
      !canonicalMediaId(input.context) ||
      (input.type !== videoType && input.type !== artworkType) ||
      ![0, 1, 2].includes(input.spoilerLevel) ||
      typeof input.locale !== 'string' ||
      input.locale.length > 35 ||
      (input.expectedReader !== null && (typeof input.expectedReader !== 'string' || input.expectedReader.length > 128))
    )
      throw new Error('Invalid gallery member');
    return input;
  })
  .handler(async ({ data }): Promise<GalleryDelivery | null> => {
    const { env } = await import('cloudflare:workers');
    const { prepareSession, sessionSubject, viewerCredential } = await import('../../../session/request');
    const { kernelClient } = await import('../../../kernel/client');
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env);
    if ((sessionSubject(request) ?? null) !== data.expectedReader) return null;
    const authorization = viewerCredential(request) ?? undefined;
    const response = await kernelClient(data.locale, authorization)
      .subjects({ id: data.id })
      .get({
        query: { context: data.context },
        headers: authorization ? { authorization } : {},
        fetch: { signal: request.signal },
      });
    if (response.status !== 200 || !response.data || response.data.account) return null;
    return memberDelivery(response.data.subject, data);
  });
