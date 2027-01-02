import type { KernelClient } from '../index.ts';
import { isPlatformClosedError } from '../platform-closed.ts';
import { decodeKernelFailure, type KernelFailure } from '../problem.ts';
import { transport } from './review.ts';
import { bookCommandKey } from './key.ts';

export type BookLabelTransferResult = {
  assigned: string[];
  existing: string[];
  /** Unsupported, excluded or still unconfirmed. */
  skipped: string[];
  issue?: 'capacity' | 'conflict' | 'refused' | 'uncertain';
  status?: number;
  retryAfter?: string;
};

const capacity = 32;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

/** Only import names which the private label store will display exactly as reviewed. */
export function isBookTransferLabel(name: string): boolean {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 200 &&
    !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(name) &&
    name ===
      name
        .normalize('NFC')
        .replace(/\p{White_Space}+/gu, ' ')
        .trim() &&
    [...name].length <= 100
  );
}

class LabelFailure extends Error {
  constructor(
    readonly issue: NonNullable<BookLabelTransferResult['issue']>,
    readonly failure?: KernelFailure,
  ) {
    super(issue);
  }
}

function receive<T>(reply: { status: number; data: T | null }, expected = 200): T {
  if (reply.status === expected && reply.data != null) return reply.data;
  const failure = decodeKernelFailure(reply);
  if (failure.kind === 'problem' && failure.problem.effect_status === 'not_applied') {
    if (failure.problem.code === 'library_label_capacity') throw new LabelFailure('capacity', failure);
    if (failure.status === 409 || failure.status === 422) throw new LabelFailure('conflict', failure);
    if (!failure.problem.retryable) throw new LabelFailure('refused', failure);
  }
  if (failure.status === 401 || failure.status === 403) throw new LabelFailure('refused', failure);
  throw new LabelFailure('uncertain', failure);
}

type Identity = { id: string; revision: number };
type Membership = Identity & { labelId: string };

function identity(value: Identity) {
  if (!uuid.test(value.id) || !Number.isInteger(value.revision) || value.revision < 1)
    throw new LabelFailure('uncertain');
  return value;
}

async function memberships(client: KernelClient, subjectId: string) {
  const { assignments, next } = receive(
    await client.libraryLabelAssignments.get({
      // Native lists emit a cursor whenever the requested window is exactly full.
      query: { subjectId, view: 'FULL', limit: capacity + 1 },
      fetch: transport,
    }),
  );
  if (next !== null || !Array.isArray(assignments) || assignments.length > capacity)
    throw new LabelFailure('uncertain');
  const current = new Map<string, Membership>();
  for (const row of assignments) {
    if (
      row.subjectId !== subjectId ||
      !('label' in row) ||
      typeof row.label.name !== 'string' ||
      !uuid.test(row.labelId) ||
      current.has(row.label.name)
    )
      throw new LabelFailure('uncertain');
    identity(row);
    current.set(row.label.name, row);
  }
  return current;
}

async function lookup(client: KernelClient, query: { q: string } | { purpose: 'wishlist' }) {
  // The literal prefix index orders an exact name first, including on a non-final page.
  const { labels } = receive(await client.libraryLabels.get({ query: { ...query, limit: 1 }, fetch: transport }));
  if (!Array.isArray(labels) || labels.length > 1) throw new LabelFailure('uncertain');
  const label = labels[0];
  if (!label) return;
  identity(label);
  if ('q' in query && label.name !== query.q) {
    if (!label.name.startsWith(query.q)) throw new LabelFailure('uncertain');
    return;
  }
  return label;
}

/**
 * Use one viewer's authenticated client and the same key when resuming a reviewed edition.
 * The caller chunks larger selections and stops on an issue. A receipt alone cannot prove
 * the assignment is still present after a lost reply or an intervening removal.
 */
export async function transferBookLabels(
  client: KernelClient,
  input: { subjectId: string; names: readonly string[]; consent: boolean; key: string },
): Promise<BookLabelTransferResult> {
  const { subjectId, key } = input;
  if (input.names.length > 8) throw new RangeError('Review at most eight labels per book transfer step.');
  const names = [...new Set(input.names)];
  const result: BookLabelTransferResult = { assigned: [], existing: [], skipped: names };
  const selected = names.filter(isBookTransferLabel);
  if (input.consent !== true || !selected.length) return result;
  if (!uuid.test(subjectId) || !key) return { ...result, issue: 'refused' };

  // Replacing a label under the same name must conflict with an earlier assignment
  // receipt. The native command binds its target ID separately from this stable key.
  async function options(step: 'create' | 'assign', name: string) {
    const id = await bookCommandKey('book-label', key, subjectId, name, step);
    return { headers: { 'idempotency-key': JSON.stringify(id) }, fetch: transport };
  }

  try {
    const current = await memberships(client, subjectId);
    const pending = new Map<string, Membership>();
    for (const name of selected) {
      if (current.has(name)) {
        result.existing.push(name);
        continue;
      }
      if (current.size + pending.size >= capacity) {
        result.issue = 'capacity';
        continue;
      }
      let label = await lookup(client, { q: name });
      if (label) {
        // Purpose is immutable and never inferred from the displayed name.
        const wishlist = await lookup(client, { purpose: 'wishlist' });
        if (wishlist?.id === label.id) continue;
      } else {
        const created = receive(await client.libraryLabels.post({ name }, await options('create', name)), 201);
        const receipt = identity(created.label);
        label = await lookup(client, { q: name });
        if (!label || label.id !== receipt.id || label.revision !== receipt.revision)
          throw new LabelFailure('conflict');
      }
      const command = client.libraryLabels({ id: label.id });
      const reply = receive(await command.$assign.post({ subjectId, expectedLabelRevision: label.revision }, await options('assign', name)));
      pending.set(name, { ...identity(reply.assignment), labelId: label.id });
    }
    if (pending.size) {
      const after = await memberships(client, subjectId);
      for (const [name, receipt] of pending) {
        const seen = after.get(name);
        if (seen?.labelId !== receipt.labelId || seen.id !== receipt.id || seen.revision !== receipt.revision)
          result.issue = 'conflict';
        else result.assigned.push(name);
      }
    }
  } catch (error) {
    result.issue = error instanceof LabelFailure ? error.issue : isPlatformClosedError(error) ? 'refused' : 'uncertain';
    const failure = error instanceof LabelFailure ? error.failure : decodeKernelFailure(error);
    if (failure?.status) result.status = failure.status;
    if (failure?.retryAfter) result.retryAfter = failure.retryAfter;
  }
  result.skipped = names.filter((name) => !result.assigned.includes(name) && !result.existing.includes(name));
  return result;
}
