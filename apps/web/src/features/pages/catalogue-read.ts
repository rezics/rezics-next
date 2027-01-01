import { createServerFn } from '@tanstack/react-start';
import { kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { loadRoutePage } from './route-page-load';

/** Read only the anonymous list plan. Selection and editorial actions stay with the current browser visit. */
export const publicLists = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const locale = locales.find((language) => language === value);
    if (!locale) throw new Error('Invalid catalogue locale');
    return locale;
  })
  .handler(({ data }) => loadRoutePage(kernelClient(data), '/', data));
