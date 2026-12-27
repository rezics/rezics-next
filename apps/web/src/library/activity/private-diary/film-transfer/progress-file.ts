import * as v from 'valibot';
import { parseJournalDateText } from '@rezics/progress';
import { progressAddressId } from '../../progress/progress-address';
import type { Reader, Selection, Target } from './adoption';
import type { Ticket } from './diary-file';

const format = 'rezics-film-progress-v1';
const maxBytes = 4 * 1024 * 1024;
const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
const id = v.pipe(v.string(), v.regex(progressAddressId));
const target = v.strictObject({
  movieId: id,
  versionId: v.nullable(id),
  date: v.pipe(
    v.string(),
    v.maxLength(10),
    v.check((text) => !text || !!parseJournalDateText(text)),
  ),
});
const decision = v.variant('kind', [
  v.strictObject({ kind: v.literal('skip') }),
  v.strictObject({ kind: v.literal('draft'), target }),
  v.strictObject({ kind: v.literal('inspect'), target, sessionId: v.nullable(id) }),
]);
const envelope = v.strictObject({
  format: v.literal(format),
  owner: hash,
  rows: v.pipe(v.array(v.strictObject({ link: hash, source: hash, decision })), v.minLength(1), v.maxLength(5000)),
});

export type Check = {
  kind: 'inspect' | 'verified' | 'observed' | 'changed';
  sessionId: string | null;
  target: Target;
  originalSource?: string;
};
export type Decision =
  | { kind: 'skip' }
  | { kind: 'draft'; selection: Selection }
  | { kind: 'suggestion'; target: Target }
  | Check;
export type Decisions = Map<number, Decision>;

export function targetOf({ movie, version, date }: Selection): Target {
  return { movieId: movie.id, versionId: version?.id ?? null, date };
}

async function digest(parts: string[]) {
  const bytes = new TextEncoder().encode(JSON.stringify([format, ...parts]));
  const data = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(data), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Distinct from native idempotency keys. Never export a command, credential, title, URL or link code.
async function fingerprints(reader: Reader, rows: Ticket[]) {
  const owner = await digest([reader.viewer]);
  const indices = new Map<number, { link: string; source: string }>();
  for (let start = 0; start < rows.length; start += 32) {
    if (!reader.current()) throw new Error('Reader changed');
    await Promise.all(
      rows.slice(start, start + 32).map(async (row) => {
        if (!row.entry || row.duplicate) return;
        const link = await digest([owner, row.entry]);
        const source = await digest([link, row.name, row.year, row.logged, row.watched, String(row.rewatch)]);
        indices.set(row.number, { link, source });
      }),
    );
  }
  return { owner, indices };
}

export async function progressFile(reader: Reader, tickets: Ticket[], decisions: Decisions) {
  const { owner, indices } = await fingerprints(
    reader,
    tickets.filter((row) => decisions.has(row.number)),
  );
  const rows: v.InferOutput<typeof envelope>['rows'] = [];
  for (const [number, item] of decisions) {
    const identity = indices.get(number);
    if (!identity) throw new Error('Missing source');
    if (item.kind === 'skip') rows.push({ ...identity, decision: { kind: 'skip' } });
    else if (item.kind === 'draft' || item.kind === 'suggestion') {
      const target = item.kind === 'draft' ? targetOf(item.selection) : item.target;
      rows.push({ ...identity, decision: { kind: 'draft', target } });
    } else {
      rows.push({
        link: identity.link,
        source: item.originalSource ?? identity.source,
        decision: { kind: 'inspect', target: item.target, sessionId: item.sessionId },
      });
    }
  }
  const data = v.parse(envelope, { format, owner, rows });
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  if (blob.size > maxBytes) throw new Error('Progress too large');
  return blob;
}

export async function restoreProgress(reader: Reader, tickets: Ticket[], file: File) {
  if (!file.size || file.size > maxBytes) throw new Error('Invalid progress size');
  const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
  if (
    !input ||
    typeof input !== 'object' ||
    !('rows' in input) ||
    !Array.isArray(input.rows) ||
    input.rows.length > 5000
  )
    throw new Error('Invalid progress');
  const data = v.parse(envelope, input, { abortEarly: true });
  if (data.owner !== (await digest([reader.viewer]))) throw new Error('Wrong owner');
  const saved = new Map(data.rows.map((row) => [row.link, row]));
  const sessions = data.rows.flatMap(({ decision }) =>
    decision.kind === 'inspect' && decision.sessionId ? [decision.sessionId] : [],
  );
  if (saved.size !== data.rows.length || sessions.length !== new Set(sessions).size)
    throw new Error('Ambiguous progress');
  const { indices } = await fingerprints(reader, tickets);
  const decisions: Decisions = new Map();
  const changed = new Set<number>();
  for (const [number, { link, source }] of indices) {
    const prior = saved.get(link);
    if (!prior) continue;
    saved.delete(link);
    const intent = prior.decision;
    // Changed or ambiguous evidence cannot carry a choice forward. A possible prior write
    // must still block a second save, even when this export corrects the viewing date.
    if (source !== prior.source || tickets[number - 1]?.conflict) {
      changed.add(number);
      if (intent.kind === 'inspect') decisions.set(number, { ...intent, originalSource: prior.source });
    } else if (intent.kind === 'draft') decisions.set(number, { kind: 'suggestion', target: intent.target });
    else decisions.set(number, intent);
  }
  return { decisions, changed, missing: saved.size, total: data.rows.length };
}
