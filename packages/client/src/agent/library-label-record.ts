import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { checkPage, invalid, page, revision, uncertain, unexpected } from './library-requests.ts';
import { AgentError, closed, id, result, type AgentContext } from './runtime.ts';

export const labelList = 'library_label.list';
export const assignmentList = 'library_label.assignment_list';
export const headRevision = t.Integer({ minimum: 1, maximum: 2_147_483_647 });
export const identity = t.Object({ id, revision: headRevision }, closed);
export const label = t.Object({ ...identity.properties, name: t.String({ minLength: 1, maxLength: 200 }) }, closed);
export const selected = t.Object({ subjectId: id, assignmentId: id, revision }, closed);
export const selectionBounds = { minItems: 1, maxItems: 16 };
export const purpose = t.Optional(t.Literal('wishlist'));
export const labelQuery = t.Object({ ...page, q: t.Optional(t.String({ maxLength: 1000 })), purpose }, closed);

export function labelName(value: string, prefix = false) {
  const display = value.normalize('NFC').replace(/\p{White_Space}+/gu, ' ').replace(/^ | $/g, '');
  if ((!prefix && !display) || /[\p{Cc}\p{Cs}]/u.test(display) || [...display].length > 100)
    invalid('Use up to 100 characters after normalization. A label needs a nonempty name.');
  return display;
}

export async function readLabels(context: AgentContext, { q, limit = 6, ...rest }: Static<typeof labelQuery>) {
  if (rest.purpose && (q !== undefined || rest.cursor)) invalid('Look up the wish list without a prefix or cursor.');
  const query = { ...rest, ...(q !== undefined && { q: labelName(q, true) }), limit };
  const response = await context.kernel().libraryLabels.get({ query });
  const { labels, next } = result(response);
  checkPage(labels, next, query);
  if (
    response.status !== 200 ||
    (rest.purpose && (labels.length > 1 || next !== null)) ||
    labels.some((row) => !Value.Check(label, row) || !row.name.startsWith(query.q ?? '')) ||
    new Set(labels.map((row) => row.id)).size !== labels.length
  )
    unexpected();
  return { labels, next };
}

// A complete live name precedes any longer prefix matches in the native unique-name index.
export async function namedLabel(context: AgentContext, name: string) {
  const { labels } = await readLabels(context, { q: name, limit: 1 });
  return labels[0]?.name === name ? labels[0] : null;
}

export async function requireLabel(context: AgentContext, expected: Static<typeof label>) {
  if (!Value.Equal(await namedLabel(context, expected.name), expected))
    throw new AgentError('The label changed. Reopen the selected ID and review the change again.', {
      code: 'review_changed',
      next: 'review_state',
    });
}

export function deletionRevision(headers: Headers, name: string, before: number) {
  const header = headers.get(name);
  if (header !== String(before + 1)) uncertain();
  return Number(header);
}
