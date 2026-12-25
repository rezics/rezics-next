import { createKernelClient, type SubjectRead } from '@rezics/client';
import { createBoundedPublicSubjectGet } from '../api/import-fetch.ts';
import { GLOBAL_CONTEXT } from '../api/public-bulk-client.ts';
import { isObject, isSubjectId, OnDemandInputError } from './input.ts';

export type IsbnLookupOptions = { apiOrigin: string; fetch?: typeof fetch; signal?: AbortSignal };
export type IsbnLookupResult =
  | { kind: 'editions'; complete: boolean; editions: { id: string; label: string }[] }
  | { kind: 'invalid-request' | 'unavailable'; status?: number };

function publicReader(options: IsbnLookupOptions) {
  let get: ReturnType<typeof createBoundedPublicSubjectGet>;
  try {
    get = createBoundedPublicSubjectGet({
      origin: options.apiOrigin,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  } catch {
    throw new OnDemandInputError('Expected a REZICS API origin.');
  }
  return createKernelClient(options.apiOrigin, {
    fetch: ((input, init) =>
      get(input instanceof Request ? input.url : String(input), init?.signal ?? options.signal)) as typeof fetch,
  });
}

/** Return exact native Edition choices for an ISBN-13 without selecting a Subject on the caller's behalf. */
export async function lookupEditionsByIsbn(isbn: string, options: IsbnLookupOptions): Promise<IsbnLookupResult> {
  if (!/^97[89][0-9]{10}$/u.test(isbn)) throw new OnDemandInputError('Expected a normalized ISBN-13.');
  const client = publicReader(options);
  try {
    const result = await client.subjects.isbn.get({ query: { isbn } });
    if (result.status === 400) return { kind: 'invalid-request', status: result.status };
    if (result.status !== 200) return { kind: 'unavailable', status: result.status };
    const data = result.data;
    if (
      !data ||
      typeof data.complete !== 'boolean' ||
      !Array.isArray(data.editions) ||
      !data.editions.every((edition) => edition && isSubjectId(edition.id) && typeof edition.label === 'string')
    )
      return { kind: 'unavailable', status: result.status };
    return {
      kind: 'editions',
      complete: data.complete,
      editions: data.editions.map(({ id, label }) => ({ id, label })),
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

type PublicReadFailure = { kind: 'unavailable'; status?: number };
type CurrentSubject = Pick<SubjectRead['subject'], 'id' | 'type' | 'labels' | 'revision' | 'release' | 'statements'>;

/** Read the public selection on demand. A redirect requires the caller to resolve the target again. */
export async function inspectSubject(
  subjectId: string,
  options: IsbnLookupOptions,
): Promise<{ kind: 'current'; subject: CurrentSubject } | PublicReadFailure> {
  if (!isSubjectId(subjectId)) throw new OnDemandInputError('Expected an explicit REZICS Subject UUID.');
  const client = publicReader(options);
  try {
    const result = await client.subjects({ id: subjectId }).get({ query: { context: GLOBAL_CONTEXT } });
    if (result.status !== 200 || !result.data) return { kind: 'unavailable', status: result.status };
    const { id, context, type, labels, revision, release, statements } = result.data.subject;
    if (
      id !== subjectId ||
      context !== GLOBAL_CONTEXT ||
      !type ||
      !release ||
      !Number.isSafeInteger(revision) ||
      revision < 1 ||
      !isObject(labels) ||
      !isObject(statements)
    )
      return { kind: 'unavailable' };
    return { kind: 'current', subject: { id, type, labels, revision, release, statements } };
  } catch {
    return { kind: 'unavailable' };
  }
}

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
}

/** A receipt is an address, never an assertion that a candidate is still pending or public. */
export async function readProposalStatus(receipt: unknown, options: IsbnLookupOptions) {
  if (
    !isObject(receipt) ||
    receipt.kind !== 'proposed-awaiting-review' ||
    !isSubjectId(receipt.subjectId) ||
    !isSubjectId(receipt.candidate) ||
    !positive(receipt.revision)
  )
    throw new OnDemandInputError('Expected a successful statement or image proposal receipt.');
  const { subjectId, candidate, revision } = receipt;
  const client = publicReader(options);
  const unavailable: PublicReadFailure = { kind: 'unavailable' };
  try {
    const result = await client.subjects({ id: subjectId }).revisions({ revision }).get();
    if (result.status !== 200 || !result.data) return { ...unavailable, status: result.status };
    const data = result.data;
    const change = data.change;
    if (
      data.subject !== subjectId ||
      data.revision.revision !== revision ||
      data.revision.kind !== 'propose' ||
      change.kind !== 'candidate' ||
      change.context !== GLOBAL_CONTEXT ||
      change.candidate !== candidate ||
      typeof change.property !== 'string' ||
      !change.property
    )
      return unavailable;
    const { decision, selected, rank } = change.reading;
    if (
      typeof selected !== 'boolean' ||
      (selected ? !rank || !['normal', 'preferred', 'deprecated'].includes(rank) : rank !== null) ||
      (decision !== null &&
        (!positive(decision.head) ||
          !positive(decision.revision) ||
          !['accept', 'reject', 'abstain'].includes(decision.verdict)))
    )
      return unavailable;
    return {
      kind: 'proposal-status' as const,
      subjectId,
      candidate,
      revision,
      property: change.property,
      decision: decision && { head: decision.head, revision: decision.revision, verdict: decision.verdict },
      selected,
      rank,
    };
  } catch {
    return unavailable;
  }
}
