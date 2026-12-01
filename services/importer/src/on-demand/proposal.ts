import { createKernelClient } from '@rezics/client';
import type { BatchReference, BatchStatement } from '@rezics/definitions/bulk';
import { checkStatementInput } from '@rezics/definitions/validate';
import { createImportFetch } from '../api/import-fetch.ts';
import { isObject, isSubjectId, OnDemandInputError, publicCitation, RECORD_BYTE_LIMIT } from './input.ts';

export type CitedStatementInput = Omit<BatchStatement, 'references' | 'rank'> & {
  rank?: 'normal' | 'preferred' | 'deprecated';
  references?: BatchReference[];
};

export type PreparedCitedProposal = {
  subjectId: string;
  idempotencyKey: string;
  citation: string;
  statement: CitedStatementInput & { references: BatchReference[] };
};

export type CitedProposalResult =
  | { kind: 'proposed-awaiting-review'; subjectId: string; candidate: string; revision: number }
  | {
      kind:
        | 'authentication-required'
        | 'forbidden'
        | 'not-found'
        | 'subject-conflict'
        | 'idempotency-conflict'
        | 'invalid-request'
        | 'unavailable'
        | 'delivery-unknown';
      status?: number;
    };

export type SubmitOptions = {
  apiOrigin: string;
  token: (fresh?: boolean) => Promise<string>;
  fetch?: typeof fetch;
  signal?: AbortSignal;
};

function hasCitation(references: BatchReference[], citation: string): boolean {
  return references.some(
    (reference) =>
      isObject(reference) &&
      Array.isArray(reference.parts) &&
      reference.parts.some(
        (part) =>
          isObject(part) &&
          isObject(part.property) &&
          part.property.id === 'schema:url' &&
          isObject(part.value) &&
          part.value.type === 'value' &&
          part.value.content === citation,
      ),
  );
}

/** Validate the portable statement and exact intent before a prepared artifact can be sent. */
export function parsePreparedCitedProposal(value: unknown): PreparedCitedProposal {
  if (!isObject(value) || Object.keys(value).sort().join(',') !== 'citation,idempotencyKey,statement,subjectId')
    throw new OnDemandInputError('Expected a prepared cited proposal.');
  if (!isSubjectId(value.subjectId)) throw new OnDemandInputError('Expected an explicit REZICS Subject UUID.');
  if (
    typeof value.idempotencyKey !== 'string' ||
    !/^[\x20-\x7e]{1,255}$/u.test(value.idempotencyKey) ||
    !value.idempotencyKey.trim()
  )
    throw new OnDemandInputError('Expected a non-empty idempotency key of at most 255 printable ASCII characters.');
  const citation = publicCitation(value.citation);
  try {
    const serialized = JSON.stringify({
      subjectId: value.subjectId,
      idempotencyKey: value.idempotencyKey,
      citation,
      statement: value.statement,
    });
    // The CLI writes a newline after the JSON. Every prepared file must fit its reader.
    if (Buffer.byteLength(serialized) + 1 > RECORD_BYTE_LIMIT) throw new RangeError();
    const proposal: PreparedCitedProposal = JSON.parse(serialized);
    if (
      checkStatementInput(proposal.statement, undefined).violations.length > 0 ||
      !hasCitation(proposal.statement.references, citation)
    )
      throw new TypeError();
    return proposal;
  } catch {
    throw new OnDemandInputError('Expected one valid proposal with the exact citation and a file of at most 1 MiB.');
  }
}

export function prepareCitedProposal(
  input: Omit<PreparedCitedProposal, 'statement'> & { statement: CitedStatementInput },
): PreparedCitedProposal {
  if (
    !isObject(input.statement) ||
    (input.statement.references !== undefined && !Array.isArray(input.statement.references))
  )
    throw new OnDemandInputError('Expected one statement with an optional array of references.');
  const citation = publicCitation(input.citation);
  const sourceReference: BatchReference = {
    parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: citation } }],
  };
  const references = input.statement.references ?? [];
  return parsePreparedCitedProposal({
    ...input,
    citation,
    statement: {
      ...input.statement,
      references: hasCitation(references, citation) ? references : [...references, sourceReference],
    },
  });
}

function failure(status: number, problem: unknown): CitedProposalResult {
  if (!Number.isInteger(status) || status < 100 || status > 599) return { kind: 'delivery-unknown' };
  const code = isObject(problem) ? problem.code : undefined;
  const effect = isObject(problem) ? problem.effect_status : undefined;
  if (status === 401) return { kind: 'authentication-required', status };
  if (status === 403) return { kind: 'forbidden', status };
  if (status === 404) return { kind: 'not-found', status };
  if (status === 409) return { kind: 'subject-conflict', status };
  if (status === 422 && code === 'idempotency_conflict') return { kind: 'idempotency-conflict', status };
  if (status === 400 || status === 413 || status === 422) return { kind: 'invalid-request', status };
  if (status === 429 || (status >= 500 && effect === 'not_applied')) return { kind: 'unavailable', status };
  return { kind: 'delivery-unknown', status };
}

/** Submit one ordinary authored candidate. The native API owns authorization and editorial decisions. */
export async function submitCitedProposal(
  input: PreparedCitedProposal,
  options: SubmitOptions,
): Promise<CitedProposalResult> {
  const proposal = parsePreparedCitedProposal(input);
  let fetch: typeof globalThis.fetch;
  try {
    fetch = createImportFetch({
      origin: options.apiOrigin,
      token: options.token,
      maxAttempts: 1,
      maxBodyBytes: RECORD_BYTE_LIMIT,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  } catch {
    throw new OnDemandInputError('Expected a REZICS API origin.');
  }
  const client = createKernelClient(options.apiOrigin, { fetch });
  try {
    const result = await client.subjects({ id: proposal.subjectId }).candidates.post(
      { statement: proposal.statement },
      {
        headers: { 'idempotency-key': JSON.stringify(proposal.idempotencyKey) },
        ...(options.signal ? { fetch: { signal: options.signal } } : {}),
      },
    );
    if (result.status !== 201) return failure(result.status, result.error?.value);
    const data = result.data;
    if (!data || !isSubjectId(data.candidate) || !Number.isSafeInteger(data.revision) || data.revision < 1)
      return { kind: 'delivery-unknown', status: 201 };
    return {
      kind: 'proposed-awaiting-review',
      subjectId: proposal.subjectId,
      candidate: data.candidate,
      revision: data.revision,
    };
  } catch {
    return { kind: 'delivery-unknown' };
  }
}
