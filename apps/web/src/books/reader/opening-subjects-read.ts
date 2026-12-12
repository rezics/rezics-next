import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import { hostedId } from './native-api';

export const openingSubjectPageSize = 4;
export type OpeningSubject = { id: string; label: string; lang: string | null };

const input = v.strictObject({
  locale: v.picklist(locales),
  subjectIds: v.pipe(v.array(hostedId), v.minLength(1), v.maxLength(openingSubjectPageSize)),
});

/** The opening supplies references only. Each label requires its own anonymous public read. */
export const readOpeningSubjects = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<OpeningSubject[]> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    if (!hasKernelOrigin()) return [];
    const client = kernelClient(data.locale);
    const rows = await Promise.all(
      [...new Set(data.subjectIds)].map(async (id): Promise<OpeningSubject | null> => {
        try {
          const result = await client.subjects({ id }).get({
            fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal },
          });
          if (result.status !== 200 || result.error || !result.data) return null;
          const { subject, summary } = result.data;
          if (subject.id !== id || subject.context !== PAGE_GLOBAL_CONTEXT || (summary && summary.id !== id))
            return null;
          const selected = summary?.label
            ? { text: summary.label.value, lang: summary.label.language }
            : pickText(subject.labels, data.locale);
          const label = selected.text.trim();
          return label && label !== id ? { id, label, lang: selected.lang } : null;
        } catch {
          return null;
        }
      }),
    );
    return rows.filter((row) => row !== null);
  });
