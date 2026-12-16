import { checkMediaImportRequest, type MediaImportRequest } from '@rezics/definitions/media-import';
import { createImportTransport, ImportTransportError } from '../api/import-client.ts';
import { OnDemandInputError, publicCitation } from './input.ts';
import type { SubmitOptions } from './proposal.ts';

export type ImageProposal = {
  property: 'schema:image' | 'rezics:galleryImage';
  request: MediaImportRequest;
  idempotencyKey: string;
};

export type ImageProposalResult =
  | { kind: 'proposed-awaiting-review'; subjectId: string; mediaId: string; candidate: string; revision: number }
  | { kind: 'pending' | 'image-rejected'; mediaId: string }
  | { kind: 'refused' | 'delivery-unknown'; status?: number };

function failure(status?: number): ImageProposalResult {
  if (status && [400, 401, 403, 404, 409, 413, 422].includes(status)) return { kind: 'refused', status };
  return { kind: 'delivery-unknown', ...(status ? { status } : {}) };
}

/** Keep image provenance and the proposed statement bound to one exact Subject through both commands. */
export async function submitImageProposal(input: ImageProposal, options: SubmitOptions): Promise<ImageProposalResult> {
  const { property, idempotencyKey } = input;
  if (property !== 'schema:image' && property !== 'rezics:galleryImage')
    throw new OnDemandInputError('Choose schema:image or rezics:galleryImage.');
  if (typeof idempotencyKey !== 'string' || !/^[\x20-\x7e]{1,255}$/u.test(idempotencyKey) || !idempotencyKey.trim())
    throw new OnDemandInputError('Expected a non-empty idempotency key of at most 255 printable ASCII characters.');
  const request = structuredClone(input.request);
  if (checkMediaImportRequest(request).length || Buffer.byteLength(JSON.stringify(request)) > 65536)
    throw new OnDemandInputError('Expected a credited image import request of at most 64 KiB.');
  const { containerId: subjectId, provenance } = request;
  const { references, ...source } = provenance;
  if (
    references.length > 16 ||
    references.some(({ parts }) => parts.length > 16) ||
    !references.some(({ parts }) =>
      parts.some(
        ({ property, value }) =>
          property.id === 'schema:url' && value.type === 'value' && !!publicCitation(value.content),
      ),
    )
  )
    throw new OnDemandInputError('Include an HTTPS source URL in up to 16 references with up to 16 parts each.');

  let transport: ReturnType<typeof createImportTransport>;
  try {
    transport = createImportTransport({
      origin: options.apiOrigin,
      tokenProvider: options.token,
      maxAttempts: 1,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  } catch {
    throw new OnDemandInputError('Expected a REZICS API origin.');
  }
  try {
    const outcome = await transport.media(request, idempotencyKey, options.signal);
    if (outcome.outcome === 'fenced') return { kind: 'refused' };
    if (outcome.outcome !== 'available')
      return {
        kind: outcome.outcome === 'pending' ? 'pending' : 'image-rejected',
        mediaId: outcome.status.media.id,
      };
    const mediaId = outcome.id;
    const { results } = await transport.batch(
      {
        commands: [
          {
            op: 'propose',
            key: idempotencyKey,
            source,
            subject: subjectId,
            statement: { property: { id: property }, value: { type: 'value', content: mediaId }, references },
          },
        ],
      },
      options.signal,
    );
    const result = results[0];
    if (!result || !('value' in result) || !('candidate' in result.value)) return failure(result?.status);
    return { kind: 'proposed-awaiting-review', subjectId, mediaId, ...result.value };
  } catch (error) {
    options.signal?.throwIfAborted();
    return failure(error instanceof ImportTransportError ? error.status : undefined);
  }
}
