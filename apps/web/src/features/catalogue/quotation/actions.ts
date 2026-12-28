import { expectedCandidateReader } from '../../../subject/candidate-admission';
import { createServerFn } from '@tanstack/react-start';
import { hasUuidShape } from '../../pages/reading-values';
import { exploreContext } from '../../pages/graph-browser/actions';
import { readQuotationPage, type QuotationRead } from './index';

export const readSubjectQuotations = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => {
    if (!value || typeof value !== 'object') throw new Error('Invalid quotation address');
    const input = value as Record<string, unknown>;
    if (
      typeof input.id !== 'string' ||
      !hasUuidShape(input.id) ||
      typeof input.locale !== 'string' ||
      input.locale.length > 35
    )
      throw new Error('Invalid quotation address');
    if (input.quote !== undefined && (typeof input.quote !== 'string' || !hasUuidShape(input.quote)))
      throw new Error('Invalid quotation address');
    if (input.cursor !== undefined && (typeof input.cursor !== 'string' || input.cursor.length > 8192))
      throw new Error('Invalid quotation address');
    if (
      input.context !== undefined &&
      (typeof input.context !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.context))
    )
      throw new Error('Invalid quotation address');
    return {
      expectedReader: input.expectedReader === null ? null : expectedCandidateReader(input),
      id: input.id,
      locale: input.locale,
      quote: input.quote as string | undefined,
      cursor: input.cursor as string | undefined,
      context: input.context as string | undefined,
      session: typeof input.session === 'string' && input.session.length <= 16384 ? input.session : undefined,
    };
  })
  .handler(async ({ data }): Promise<QuotationRead> => {
    const prepared = await exploreContext(data.locale, data.expectedReader);
    if (!prepared) return { ok: false, reason: 'denied' };
    const { fetchGuideRelease } = await import('../definition-guide');
    const headers = prepared.authorization ? { authorization: prepared.authorization } : {};
    let release;
    try {
      release = await fetchGuideRelease(prepared.client, undefined, headers);
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
    return readQuotationPage(prepared.client, prepared.authorization, release, data.id, data.locale, data);
  });

/** The overview lists public titles only. The quotation reader owns body and evidence disclosure. */
export const readPublicQuoteTitles = createServerFn({ method: 'GET' })
  .validator((id: string) => {
    if (typeof id !== 'string' || !hasUuidShape(id)) throw new Error('Invalid quotation source');
    return id;
  })
  .handler(async ({ data: id }) => {
    const { kernelClient } = await import('../../../kernel/client');
    const { getRequest, setResponseHeader } = await import('@tanstack/react-start/server');
    setResponseHeader('cache-control', 'private, no-store');
    const page = await kernelClient()
      .subjects({ id })
      .community.get({
        query: { kind: 'quotation', limit: '3' },
        fetch: { signal: getRequest().signal },
      });
    if (!page.data || page.status !== 200) return null;
    return page.data.entries
      .slice(0, 3)
      .flatMap((row) => (row.kind === 'quotation' && hasUuidShape(row.id) ? [{ id: row.id, label: row.label }] : []));
  });
