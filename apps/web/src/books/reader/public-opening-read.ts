import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { checkDocument, documentPhotoAlts, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { locales } from '../../paraglide/runtime.js';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import { reportVerificationConfig } from '../../report/verification-config';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import {
  DOCUMENT_MEDIA_LIMIT,
  loadManuscriptDocumentMedia,
  type DocumentImagePresentation,
} from '../../threads/document-media';
import { hostedId, type HostedFailure, type HostedRead } from './native-api';
import { hostedBookViewerSchema } from './native-read';

const input = v.strictObject({
  catalogueId: hostedId,
  expectedRevisionId: v.optional(hostedId),
  locale: v.picklist(locales),
  viewer: hostedBookViewerSchema,
});
const openingSchema = v.strictObject({
  catalogueId: hostedId,
  documentId: hostedId,
  revisionId: hostedId,
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  title: v.pipe(
    v.string(),
    v.maxLength(512),
    v.check((text) => !!text.trim() && !text.includes('\0') && text.isWellFormed() && [...text].length <= 256),
  ),
  body: v.custom<DocumentSnapshot>(checkDocument),
  licence: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  subjectIds: v.pipe(
    v.array(hostedId),
    v.maxLength(128),
    v.check((ids) => new Set(ids).size === ids.length),
  ),
});

export type PublicBookOpening = v.InferOutput<typeof openingSchema>;
export type PublicBookOpeningResult =
  | HostedFailure
  | {
      state: 'ready';
      opening: PublicBookOpening;
      images: readonly DocumentImagePresentation[];
      verification: VerificationConfig;
    };

async function matchesOpening(opening: PublicBookOpening, catalogueId: string) {
  if (
    opening.catalogueId !== catalogueId ||
    opening.documentId !== catalogueId ||
    opening.revisionId.slice(24, 28) !== catalogueId.slice(24, 28)
  )
    return false;
  const bytes = new TextEncoder().encode(serializeDocument(opening.body));
  if (bytes.byteLength > 2_097_152) return false;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('') === opening.sha256;
}

/** Opening visibility is independent of the first chapter release. */
export const readPublicBookOpening = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<PublicBookOpeningResult> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied' };
      const authorization = viewerCredential(request);
      const subject = sessionSubject(request);
      if (carriesSession(request) && !authorization) return { state: 'unavailable' };
      if (data.viewer.kind === 'session') {
        if (!authorization || subject !== data.viewer.subject) return { state: 'denied' };
      } else if (authorization || subject !== undefined) return { state: 'denied' };
      if (!hasKernelOrigin()) return { state: 'unavailable' };

      const { signal } = request;
      const { catalogueId } = data;
      const client = kernelClient(data.locale, authorization ?? undefined);
      async function read(): Promise<HostedRead<PublicBookOpening>> {
        signal.throwIfAborted();
        const result = await client.hostedCatalogues({ id: catalogueId }).opening.get({
          ...(authorization ? { headers: { authorization } } : {}),
          fetch: { signal, cache: 'no-store', redirect: 'manual' },
        });
        signal.throwIfAborted();
        const status: number = result.status;
        if (status === 401 || status === 403) return { state: 'denied' };
        if (status === 404) return { state: 'not-found' };
        if (status === 400 || status === 412) return { state: 'changed' };
        if (status !== 200 || result.error) return { state: 'unavailable' };
        const parsed = v.safeParse(openingSchema, result.data);
        if (!parsed.success || !(await matchesOpening(parsed.output, catalogueId))) return { state: 'unavailable' };
        return { state: 'ready', value: parsed.output };
      }

      const selected = await read();
      if (selected.state !== 'ready') return selected;
      const opening = selected.value;
      if (data.expectedRevisionId && opening.revisionId !== data.expectedRevisionId) return { state: 'changed' };
      const ids = [...documentPhotoAlts(opening.body.doc, true).keys()]
        .filter((id) => v.is(hostedId, id))
        .slice(0, DOCUMENT_MEDIA_LIMIT);
      let images: readonly DocumentImagePresentation[] = [];
      if (ids.length) {
        signal.throwIfAborted();
        const { documentId, revisionId, sha256 } = opening;
        const target = { catalogueId, documentId, revisionId, sha256 };
        const media = await loadManuscriptDocumentMedia(client, ids, target, authorization, signal);
        // Media can finish after withdrawal or republication. Only the public opening can confirm this selection.
        const current = await read();
        if (current.state !== 'ready') return current;
        if (current.value.revisionId !== revisionId || current.value.sha256 !== sha256) return { state: 'changed' };
        if (media.kind === 'ready')
          images = [...media.images.values()].filter((image) => image.containerId === catalogueId);
      }
      signal.throwIfAborted();
      if (viewerCredential(request) !== authorization || sessionSubject(request) !== subject) return { state: 'denied' };
      return {
        state: 'ready',
        opening,
        images,
        verification: reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]),
      };
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
    }
  });
