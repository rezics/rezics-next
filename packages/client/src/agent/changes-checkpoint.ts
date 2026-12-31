import { MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language';
import { base64url } from 'jose';
import { Type as t, type Static, type TSchema } from 'typebox';
import { Value } from 'typebox/value';
import { AgentError, closed, id, type AgentContext } from './runtime.ts';
import { hostedId } from './studio-contract.ts';
import { reviewDigest } from './subject-preview.ts';

const scope = t.Union([
  t.Object({ kind: t.Literal('library'), subjectId: id }, closed),
  t.Object({ kind: t.Literal('progress'), sessionId: id }, closed),
  t.Object({ kind: t.Literal('completions') }, closed),
  t.Object({ kind: t.Literal('collection'), collectionId: id }, closed),
  t.Object({ kind: t.Literal('subject'), subjectId: id }, closed),
  t.Object(
    {
      kind: t.Literal('related_books'),
      subjectId: id,
      relation: t.Union([t.Literal('editions'), t.Literal('translations'), t.Literal('authored')]),
      resourceLanguage: t.Optional(
        t.String({
          pattern: '^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$',
          maxLength: 12,
          description: 'Exact language of the linked Edition or Book, independent of its display label.',
        }),
      ),
    },
    closed,
  ),
  t.Object(
    {
      kind: t.Literal('publication'),
      catalogueId: hostedId,
      chapter: t.Optional(
        t.Object(
          {
            occurrenceId: hostedId,
            bodyLanguage: t.Optional(t.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH })),
          },
          closed,
        ),
      ),
    },
    closed,
  ),
  t.Object({ kind: t.Literal('manuscript'), catalogueId: id, documentId: id }, closed),
  t.Object({ kind: t.Literal('knowledge'), notebookId: id, documentId: id }, closed),
  t.Object({ kind: t.Literal('memo_reference'), sourceMemoId: id, targetMemoId: id }, closed),
]);
const checkpoint = t.String({ pattern: '^[A-Za-z0-9_-]+$', maxLength: 8192 });
export const changesInput = t.Object({ scope, checkpoint: t.Optional(checkpoint) }, closed);
export type ChangeScope = Static<typeof scope>;
export type ChangesInput = Static<typeof changesInput>;
export const pageLimit = 20;

export function invalidCheckpoint(): never {
  throw new AgentError('Use the last completed checkpoint for this host, account and selection or take a new baseline.', {
    code: 'invalid_checkpoint',
    next: 'restart_selection',
  });
}

export function invalidPage(): never {
  throw new AgentError('The selected change page could not be verified. Keep the last accepted checkpoint.', {
    code: 'invalid_change_page',
    next: 'review_state',
  });
}

export function validateWindow(rows: readonly unknown[], next: string | null, limit: number) {
  if (
    !Array.isArray(rows) ||
    rows.length > limit ||
    (next !== null && (typeof next !== 'string' || !next || next.length > 4096))
  )
    invalidPage();
}

export function previous<T extends TSchema>(schema: T, value: unknown): Static<T> | undefined {
  if (value === undefined) return;
  if (!Value.Check(schema, value)) invalidCheckpoint();
  return value as Static<T>;
}

// A portable consistency check, never a credential. The selector always comes from the validated request.
// Neither the host address nor the account needs to travel in a checkpoint.
export function checkpointFor(context: AgentContext, selected: ChangeScope) {
  const binding = [
    'rezics-changes-v1',
    context.origin(),
    context.account(),
    Object.entries(selected).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  ];
  async function encode(position: unknown) {
    const digest = await reviewDigest([...binding, position]);
    const token = base64url.encode(JSON.stringify([position, digest]));
    if (!Value.Check(checkpoint, token)) invalidPage();
    return token;
  }
  async function decode(token: string | undefined): Promise<unknown> {
    if (token === undefined) return;
    try {
      const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(base64url.decode(token)));
      if (Array.isArray(data) && data.length === 2 && (await encode(data[0])) === token) return data[0];
    } catch {
      // Do not echo any part of a private or malformed bookmark.
    }
    invalidCheckpoint();
  }
  return { encode, decode };
}

export function quiet(position: unknown, baseline: boolean, coverage: 'history' | 'head' | 'arrivals' = 'history') {
  return { state: baseline ? 'baseline' : 'unchanged', coverage, position, end: true, items: [] } as const;
}

export function review<T>(position: unknown, reason: string, items: T[]) {
  return { state: 'review', reason, coverage: 'head', position, end: true, items } as const;
}

export function history<T>(position: unknown, end: boolean, items: T[]) {
  return { state: 'changed', coverage: 'history', position, end, items } as const;
}
