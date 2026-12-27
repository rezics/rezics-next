import { env } from 'cloudflare:workers';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { readWithin } from '../kernel/read-deadline';
import type { ProductEntryConfig } from '../product-entry-config';
import { directorySites, type ProductSites } from './sites.server';

export type { ProductSites };

const readProductSites = createServerFn({ method: 'GET' }).handler(() => {
  setResponseHeader('cache-control', 'private, no-store');
  return directorySites(getRequest(), env as ProductEntryConfig);
});

export async function loadProductSites(signal: AbortSignal): Promise<ProductSites> {
  try {
    return await readWithin((signal) => readProductSites({ signal }), signal, 3_000);
  } catch {
    signal.throwIfAborted();
    // A failed optional read must leave all Main starts usable.
    return {};
  }
}
