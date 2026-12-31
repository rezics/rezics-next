import { parseFilter } from '@rezics/filter';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { retryAfterSeconds } from '../problem.ts';
import { AgentError, closed, id, result, type AgentContext } from './runtime.ts';

export const visibility = t.Union([t.Literal('private'), t.Literal('unlisted'), t.Literal('public')]);
export const revision = t.Integer({ minimum: 1, maximum: 2_147_483_647 });
export const initialRevision = t.Integer({ minimum: 0, maximum: 2_147_483_647 });
export const reviewed = { key: id, confirmed: t.Literal(true) };
export const deletion = { deletionId: id, revision };
export const cursor = t.String({ minLength: 1, maxLength: 4096 });
export const page = { cursor: t.Optional(cursor), limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })) };
export const filter = t.Object(
  {},
  {
    minProperties: 1,
    maxProperties: 1,
    additionalProperties: true,
    description:
      'Native Filter document. Use type, statement, owner or saved conditions with and, or and not. Example {"type":{"in":["schema:Book"]}}.',
  },
);
export const targetList = { collectionId: id, expectedVisibility: visibility };
export const note = t.Union([t.String({ maxLength: 1000, pattern: '^[^\\u0000]*$' }), t.Null()]);
const reference = t.Object({ id, statement: id }, closed);
export const destination = t.Object(
  {
    context: id,
    holderId: id,
    statement: id,
    series: t.Optional(reference),
    language: t.Optional(t.String({ pattern: '^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$' })),
    languageStatement: t.Optional(id),
    origin: t.Optional(reference),
  },
  closed,
);

export function invalid(message: string): never {
  throw new AgentError(message, { code: 'invalid_arguments', next: 'inspect_schema' });
}

export function reviewAgain(message: string): never {
  throw new AgentError(message, { code: 'review_required', next: 'review_state' });
}

export function uncertain(): never {
  throw new AgentError(
    'Unexpected command receipt. Reconcile the original selection and retry only with the original key and input.',
    {
      code: 'invalid_receipt',
      next: 'reconcile',
      effect_status: 'unknown',
    },
  );
}

export function condition(input: unknown) {
  try {
    return parseFilter(input);
  } catch {
    invalid('Invalid Library filter. Keep every requested condition and correct the predicate.');
  }
}

export function checkPage(
  rows: readonly unknown[],
  next: string | null,
  { limit = 20, cursor: previous }: { limit?: number; cursor?: string },
) {
  if (
    !Array.isArray(rows) ||
    rows.length > limit ||
    (next !== null && (!Value.Check(cursor, next) || previous === next))
  )
    reviewAgain('Invalid continuation or page. Restart this selection from its first page.');
}

export function preparing(headers: Headers) {
  return { preparing: true, retryAfterSeconds: retryAfterSeconds(headers.get('retry-after')) ?? 1 };
}

export function requireGrant(context: AgentContext, access: 'publish' | 'discard') {
  if (!context.canAccess(access))
    throw new AgentError('This change requires the host’s ' + access + ' permission.', {
      code: 'access_required',
      next: 'check_access',
    });
}

export function audience(context: AgentContext, value: Static<typeof visibility>) {
  if (value !== 'private') requireGrant(context, 'publish');
}

export function requireOperation(context: AgentContext, operation: string) {
  if (!context.allows(operation))
    throw new AgentError('This selection needs access to ' + operation + '.', {
      code: 'access_required',
      next: 'check_access',
    });
}

export async function readCollection(
  context: AgentContext,
  collectionId: string,
  query: {
    ownerManagement?: boolean;
    reviewCopy?: boolean;
    reviewCursor?: string;
  } = {},
) {
  requireOperation(context, 'collection.get');
  const { collection } = result(await context.kernel().collections({ collectionId }).get({ query }));
  if (
    collection?.id !== collectionId ||
    !Value.Check(visibility, collection.visibility) ||
    !Value.Check(initialRevision, collection.revision) ||
    (query.ownerManagement && collection.curatorAccountId !== context.account())
  )
    reviewAgain('Unexpected Collection identity, viewer or revision.');
  return collection;
}

// Native CAS belongs after receipt lookup. Never replace a reviewed revision with a newer read.
export async function checkAudience(
  context: AgentContext,
  collectionId: string,
  expected: Static<typeof visibility>,
  transition?: { visibility: Static<typeof visibility>; revision: number },
) {
  audience(context, expected);
  if (transition) audience(context, transition.visibility);
  const collection = await readCollection(context, collectionId);
  const possibleReplay =
    transition && collection.visibility === transition.visibility && collection.revision > transition.revision;
  if (collection.visibility !== expected && !possibleReplay)
    reviewAgain('The Collection audience changed. Check the list and review the exact change again.');
  return collection;
}

export function deletionReceipt(response: { status: number; data: unknown; response: Response }, member: boolean) {
  if (response.status !== 204) {
    result(response);
    uncertain();
  }
  const prefix = member ? 'Library-Collection-Member-Deletion-' : 'Library-Collection-Deletion-';
  const deletionId = response.response.headers.get(prefix + 'Id');
  const raw = response.response.headers.get(prefix + 'Revision');
  const value = Number(raw);
  if (!Value.Check(id, deletionId) || !raw || String(value) !== raw || !Value.Check(revision, value))
    throw new AgentError('Removal was applied without a usable restore receipt. Check Trash before proceeding.', {
      code: 'missing_receipt',
      effect_status: 'applied',
      next: 'read_state',
    });
  return { deletionId, revision: value };
}
