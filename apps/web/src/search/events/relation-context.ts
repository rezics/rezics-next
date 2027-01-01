import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';
import { searchReadTimeout } from '../search-read-timeout';
import type { EventProperty } from './relation-model';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Only the active terms of this reader's Context can supplement the released vocabulary. */
export const readEventTerms = createServerFn({ method: 'GET' })
  .validator(
    v.parser(
      v.strictObject({
        contextId: v.pipe(v.string(), v.uuid()),
        locale: v.pipe(v.string(), v.minLength(1), v.maxLength(35)),
        owner: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
      }),
    ),
  )
  .handler(async ({ data }): Promise<EventProperty[] | null> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    const { EXTENSION_FORMAT, EXTENSION_LIMITS, termContext } = await import('@rezics/definitions/extension');
    const { kernelClient } = await import('../../kernel/client');
    const { readScopedSearchReader } = await import('../search-reader');
    const { locale, contextId } = data;
    if (contextId === PAGE_GLOBAL_CONTEXT) return [];
    return readWithin(
      async (signal) => {
        const viewer = await readScopedSearchReader(request);
        if (!viewer || viewer.owner !== data.owner) return null;
        const result = await kernelClient(locale, viewer.authorization)
          .contexts({ id: contextId })
          .definitions.get({
            fetch: { signal, cache: 'no-store', redirect: 'manual' },
            ...(viewer.authorization ? { headers: { authorization: viewer.authorization } } : {}),
          });
        if (result.status !== 200 || !result.data) return null;
        const extension: unknown = result.data.extension;
        if (!extension) return [];
        if (
          !record(extension) ||
          extension.format !== EXTENSION_FORMAT ||
          extension.context !== contextId ||
          !record(extension.terms) ||
          Object.keys(extension.terms).length > EXTENSION_LIMITS.terms
        )
          return null;
        const properties: EventProperty[] = [];
        for (const [id, term] of Object.entries(extension.terms)) {
          if (
            termContext(id) !== contextId ||
            !record(term) ||
            term.deprecated ||
            !record(term.relation) ||
            !Array.isArray(term.domain) ||
            !term.domain.includes('schema:Event') ||
            !record(term.labels) ||
            !Array.isArray(term.targets) ||
            !term.targets.length ||
            !term.targets.every((target) => typeof target === 'string')
          )
            continue;
          const labels = Object.fromEntries(
            Object.entries(term.labels).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
          );
          properties.push({ id, label: pickText(labels, locale).text || id, targets: term.targets });
        }
        return properties;
      },
      request.signal,
      searchReadTimeout,
    );
  });
