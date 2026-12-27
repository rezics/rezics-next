import { createKernelClient } from '@rezics/client';
import settings from '../../../../project.inlang/settings.json' with { type: 'json' };
import { readWithin } from '../../../kernel/read-deadline';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import { readPublicOverview } from '../public-overview';
import { validOrigin } from './address';
import type { ReadSource } from './project';
import { publicSource } from './source';

/** Bind a host-approved Kernel and language. No client session survives a read. */
export function createCiteReader({ kernelOrigin, locale }: { kernelOrigin: string; locale: string }): ReadSource {
  if (!validOrigin(kernelOrigin) || !settings.locales.includes(locale)) throw new TypeError('Invalid Cite reader');
  return (id, signal) =>
    readWithin(
      async (active) => {
        const page = await readPublicOverview(createKernelClient(kernelOrigin), id, locale, active);
        return page ? (publicSource(page, id, locale) ?? null) : null;
      },
      signal,
      searchReadTimeout,
    );
}
