import { createImportFetch } from '../api/import-fetch.ts';
import { isObject, isSubjectId, OnDemandInputError, RECORD_BYTE_LIMIT } from './input.ts';
import type { SubmitOptions } from './proposal.ts';
import type { WikidataPlaceRecord } from './wikidata-place.ts';

type PlaceProposalReceipt = { kind: 'proposed-awaiting-review'; subjectId: string; candidateId: string };
type PlaceProposalFailure = { kind: 'refused' | 'delivery-unknown'; status?: number };

export async function submitPlaceProposal(
  input: { subjectId: string; snapshot: WikidataPlaceRecord; idempotencyKey: string },
  options: SubmitOptions,
): Promise<PlaceProposalReceipt | PlaceProposalFailure> {
  const { subjectId, snapshot, idempotencyKey } = input;
  if (!isSubjectId(subjectId) || !isObject(snapshot))
    throw new OnDemandInputError('Expected an explicit REZICS Subject UUID and a prepared Wikidata place snapshot.');
  if (typeof idempotencyKey !== 'string' || !/^[\x20-\x7e]{1,255}$/u.test(idempotencyKey) || !idempotencyKey.trim())
    throw new OnDemandInputError('Expected a non-empty idempotency key of at most 255 printable ASCII characters.');
  const body = JSON.stringify({ subjectId, snapshot });
  if (Buffer.byteLength(body) > RECORD_BYTE_LIMIT) throw new OnDemandInputError('Place proposal exceeds 1 MiB.');
  const origin = URL.parse(options.apiOrigin);
  if (!origin) throw new OnDemandInputError('Expected a REZICS API origin.');
  const fetch = createImportFetch({
    origin: options.apiOrigin,
    token: options.token,
    maxAttempts: 1,
    maxBodyBytes: RECORD_BYTE_LIMIT,
    ...(options.fetch && { fetch: options.fetch }),
  });
  try {
    const result = await fetch(new URL('/v1/geo/places:propose', origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(idempotencyKey) },
      body,
      ...(options.signal && { signal: options.signal }),
    });
    if (result.status !== 201) {
      const refused = [400, 401, 403, 404, 409, 413, 422].includes(result.status);
      return { kind: refused ? 'refused' : 'delivery-unknown', status: result.status };
    }
    const receipt: unknown = await result.json();
    return isObject(receipt) && receipt.subjectId === subjectId && isSubjectId(receipt.candidateId)
      ? { kind: 'proposed-awaiting-review', subjectId, candidateId: receipt.candidateId }
      : { kind: 'delivery-unknown', status: 201 };
  } catch {
    return { kind: 'delivery-unknown' };
  }
}
