import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { viewerCredential } from '../session/request';
import { loadSubject } from '../subject/load-subject';
import {
  editionLinkAddress,
  editionLinkLines,
  editionLinkOrigin,
  type EditionLinkPreview,
  type EditionLinkRow,
} from './collection-edition-links';
import { loadCollectionDestination } from './collection-read';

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

    const rows: EditionLinkRow[] = [];
    const reads = new Map<string, Awaited<ReturnType<typeof loadSubject>>>();
    for (const input of data.lines) {
      request.signal.throwIfAborted();
      const address = editionLinkAddress(input);
      if (!address) {
        rows.push({ input, status: 'invalid' });
        continue;
      }
      try {
        const key = `${address.locale}:${address.id}`;
        let result = reads.get(key);
        if (!result) {
          result = await loadSubject(
            kernelClient(address.locale, authorization),
            address.id,
            address.locale,
            request.signal,
          );
          reads.set(key, result);
        }
        if (
          result.kind === 'missing' ||
          (result.value.subject.type !== 'bf:Instance' && !result.value.read.summary?.types.includes('bf:Instance'))
        ) {
          rows.push({ input, status: 'invalid' });
          continue;
        }
        const href = new URL(result.value.href, editionLinkOrigin);
        rows.push({
          input,
          status:
            result.value.id === address.id && decodeURIComponent(href.pathname) === address.path
              ? 'canonical'
              : 'redirect',
          id: result.value.id,
          title: result.value.label,
          href: href.href,
        });
      } catch {
        request.signal.throwIfAborted();
        rows.push({ input, status: 'unavailable' });
      }
    }
    return { destination, rows };
  });
