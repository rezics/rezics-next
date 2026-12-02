import { createImportFetch } from '../api/import-fetch.ts';
import { isObject, isSubjectId, OnDemandInputError, RECORD_BYTE_LIMIT } from './input.ts';
import type { SubmitOptions } from './proposal.ts';
import type { WikidataPlaceRecord } from './wikidata-place.ts';

type PlaceProposalFailure = { kind: 'refused' | 'delivery-unknown'; status?: number };
type Receipt<Field extends string> = { kind: 'proposed-awaiting-review'; subjectId: string } & Record<Field, string>;

async function submitGeometryImport<const Field extends 'candidateId' | 'boundaryCandidateId'>(
  input: { subjectId: string; idempotencyKey: string },
  record: { snapshot: WikidataPlaceRecord } | { boundary: unknown },
  method: 'propose' | 'proposeBoundary',
  field: Field,
  options: SubmitOptions,
): Promise<Receipt<Field> | PlaceProposalFailure> {
  const { subjectId, idempotencyKey } = input;
  const payload = 'snapshot' in record ? record.snapshot : record.boundary;
  if (!isSubjectId(subjectId) || !isObject(payload))
    throw new OnDemandInputError('Expected an explicit REZICS Subject UUID and a prepared geographic snapshot.');
  if (typeof idempotencyKey !== 'string' || !/^[\x20-\x7e]{1,255}$/u.test(idempotencyKey) || !idempotencyKey.trim())
    throw new OnDemandInputError('Expected a non-empty idempotency key of at most 255 printable ASCII characters.');
  const body = JSON.stringify({ subjectId, ...record });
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
    const result = await fetch(new URL(`/v1/geo/places:${method}`, origin), {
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
    if (!isObject(receipt) || receipt.subjectId !== subjectId || !isSubjectId(receipt[field]))
      return { kind: 'delivery-unknown', status: 201 };
    const candidate = { [field]: receipt[field] } as Record<Field, string>;
    return { kind: 'proposed-awaiting-review', subjectId, ...candidate };
  } catch {
    return { kind: 'delivery-unknown' };
  }
}

export function submitPlaceProposal(
  input: { subjectId: string; snapshot: WikidataPlaceRecord; idempotencyKey: string },
  options: SubmitOptions,
) {
  return submitGeometryImport(input, { snapshot: input.snapshot }, 'propose', 'candidateId', options);
}

export function submitPlaceBoundary(
  input: { subjectId: string; boundary: unknown; idempotencyKey: string },
  options: SubmitOptions,
) {
  return submitGeometryImport(input, { boundary: input.boundary }, 'proposeBoundary', 'boundaryCandidateId', options);
}
