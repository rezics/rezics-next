import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../../kernel/client';
import type { SessionEnv } from '../../../session/client';
import { viewerCredential } from '../../../session/request';
import { loadSubject } from '../../../subject/load-subject';
import { editionLinkLines, previewEditionLinkRows, type EditionLinkPreview } from './collection-edition-links';
import { loadCollectionDestination } from '../reader/collection-read';

export const previewCollectionEditionLinks = createServerFn({ method: 'POST' })
  .validator((input: { collectionId: string; text: string }) => {
    const lines = typeof input?.text === 'string' ? editionLinkLines(input.text) : null;
    if (typeof input?.collectionId !== 'string' || !input.collectionId || input.collectionId.length > 128 || !lines)
      throw new Error('Invalid Edition-link preview');
    return { collectionId: input.collectionId, lines };
  })
  .handler(async ({ data }): Promise<EditionLinkPreview | null> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    const destination = await loadCollectionDestination(
      kernelClient(),
      request,
      env as Partial<SessionEnv>,
      data.collectionId,
      'private',
    );
    const authorization = viewerCredential(request);
    if (!destination || !authorization) return null;

    const rows = await previewEditionLinkRows(
      data.lines,
      async ({ id, locale }) => {
        const result = await loadSubject(kernelClient(locale, authorization), id, locale, request.signal);
        if (
          result.kind === 'missing' ||
          (result.value.subject.type !== 'bf:Instance' && !result.value.read.summary?.types.includes('bf:Instance'))
        )
          return null;
        return { id: result.value.id, title: result.value.label, href: result.value.href };
      },
      request.signal,
    );
    return { destination, rows };
  });
