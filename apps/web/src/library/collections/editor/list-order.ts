import {
  handoffPromptLimit,
  readHandoffReply,
  type AgentHandoffContext,
  type AgentHandoffProposal,
} from '@rezics/operations/agent-handoff';
import { inferenceReplyLimit, isInferenceTask, type ListOrderTask } from '@rezics/operations/inference';
import { isCollectionTarget } from '@rezics/operations/resource';
import { parseTemplateJson } from '../../../templates/portable';
import { LIBRARY_PAGE_LIMIT } from '../../read-query';
import type { CollectionMember } from '../../reads';
import { admitsCollectionOperation } from '../collection-records';
import { memberTarget, memberTitle } from '../collection-resource';
import type { EditableCollectionPage } from '../reader/collection-load';
import { COLLECTION_MOVE_CURSOR_MAX_LENGTH } from './collection-placement-journey/model';
import { collectionCopyId, COLLECTION_PRIVATE_COPY_REVISION_MAX } from './collection-private-copy';

export type ListContext = Extract<AgentHandoffContext, { kind: 'list' }>;
export type ListOrder = Extract<AgentHandoffProposal, { kind: 'list' }>['order'];
export type OrderEntry = ListContext['items'][number] & { member: CollectionMember };
export type ReadOrderPage = (manual?: { cursor: string | undefined }) => Promise<EditableCollectionPage>;
export const orderLimit = 20;

export function admitsOrder(page: EditableCollectionPage) {
  return (
    page.provenance?.mode === 'session' &&
    !!page.provenance.viewerId &&
    collectionCopyId.test(page.id) &&
    !!page.visibility &&
    Number.isSafeInteger(page.revision) &&
    page.revision > 0 &&
    page.revision <= COLLECTION_PRIVATE_COPY_REVISION_MAX &&
    page.memberState === 'ready' &&
    !page.filterStatus &&
    !page.filterIgnored?.length &&
    (!page.filterActive || !!page.filter) &&
    (page.filter
      ? !!page.filteredMembers && page.filteredMembers.length <= LIBRARY_PAGE_LIMIT && !!page.filterReleaseKey
      : !page.filteredMembers) &&
    (page.cursor === undefined ||
      (page.cursor.length > 0 && page.cursor.length <= COLLECTION_MOVE_CURSOR_MAX_LENGTH)) &&
    page.firstPage === (page.cursor === undefined) &&
    page.members.length <= LIBRARY_PAGE_LIMIT &&
    page.members.every(({ id }) => collectionCopyId.test(id)) &&
    new Set(page.members.map((row) => row.id)).size === page.members.length &&
    (page.next === null ||
      (page.next.length > 0 && page.next.length <= COLLECTION_MOVE_CURSOR_MAX_LENGTH && page.next !== page.cursor)) &&
    admitsCollectionOperation(page.viewerActions, 'collection:update', 'collection.update') &&
    admitsCollectionOperation(page.viewerActions, 'collection:update', 'collection_member.move')
  );
}

// Filtered rows are canonical Subjects. The owner window supplies the actual repeated occurrences.
export function orderEntries(source: EditableCollectionPage, members: CollectionMember[]): OrderEntry[] {
  const matches =
    source.filteredMembers && new Set(source.filteredMembers.flatMap(({ subject }) => (subject ? [subject.id] : [])));
  return members.flatMap((member, index) => {
    const target = memberTarget(member);
    if (!isCollectionTarget(target) || (matches && (!member.subject || !matches.has(member.subject.id)))) return [];
    const label = memberTitle(member)
      .toWellFormed()
      .replace(/[\p{Cc}\u2028-\u202e\u2066-\u2069]/gu, ' ')
      .trim();
    if (!label || label === target.id || label === member.subject?.id || label === member.id) return [];
    const title = label.length <= 180 ? label : label.slice(0, 179).replace(/[\uD800-\uDBFF]$/, '') + '…';
    return [{ number: index + 1, title, member }];
  });
}

export function sameList(source: EditableCollectionPage, page: EditableCollectionPage) {
  return (
    admitsOrder(source) &&
    admitsOrder(page) &&
    source.id === page.id &&
    source.revision === page.revision &&
    source.visibility === page.visibility &&
    source.provenance?.viewerId === page.provenance?.viewerId
  );
}

function windowKey(page: EditableCollectionPage) {
  return JSON.stringify([
    page.provenance?.request,
    page.cursor,
    page.firstPage,
    page.filter,
    page.filterReleaseKey,
    page.filterType,
    page.filteredMembers?.map(({ subject, subjectId }) => [subjectId, subject?.id]),
    page.members.map((member) => [
      member.id,
      memberTarget(member),
      member.subject?.id,
      member.resource?.threadId,
      member.destination,
      memberTitle(member),
      member.note,
    ]),
  ]);
}

export function sameOrderWindow(before: EditableCollectionPage, after: EditableCollectionPage) {
  return sameList(before, after) && windowKey(before) === windowKey(after);
}

export function listContext(revision: number, entries: readonly OrderEntry[]): ListContext {
  return { kind: 'list', revision, items: entries.map(({ number, title }) => ({ number, title })) };
}

// The brief and this exact projection go to quote and approval. Only the local handoff has a revision.
export function listOrderTask(context: ListContext, brief: string, ticket: string) {
  const task: ListOrderTask = {
    purpose: 'list_order',
    ticket,
    request: brief.trim(),
    items: context.items.map(({ number, title }) => ({ number, title })),
  };
  return isInferenceTask(task) ? task : null;
}

export function readHostedOrder(task: ListOrderTask, revision: number, input: string) {
  if (input.length > inferenceReplyLimit) return;
  const { ticket, request, items } = task;
  const reply = readHandoffReply(
    { version: 1, ticket, request, context: { kind: 'list', revision, items } },
    parseTemplateJson(input),
  );
  return reply?.kind === 'list' ? reply.order : undefined;
}

/** Checked entries fill only their own slots. The other positions, including skipped repeats, stay fixed. */
export function placeOrder(entries: readonly OrderEntry[], order: ListOrder, accepted: ReadonlySet<number>) {
  const byNumber = new Map(entries.map((entry) => [entry.number, entry]));
  const chosen = order.filter(({ number }) => accepted.has(number));
  let index = 0;
  return entries.map((slot) => {
    const number = accepted.has(slot.number) ? chosen[index++]!.number : slot.number;
    return { ...byNumber.get(number)!, position: slot.number };
  });
}

export function draftOrder(members: CollectionMember[], placements: ReturnType<typeof placeOrder>, firstPage: boolean) {
  const next = [...members];
  const moved = new Set<string>();
  for (const { member, number, position } of placements) {
    if (members[number - 1] !== member || !members[position - 1]) return;
    if (number === position) continue;
    if (!firstPage && (number === 1 || position === 1)) return;
    next[position - 1] = member;
    moved.add(member.id);
  }
  if (!moved.size || new Set(next.map((member) => member.id)).size !== members.length) return;
  return { members: next, moved };
}

// A filtered result identifies Subjects. Unlisted lists have no exact occurrence reader for a host.
export function supportsHostOrder(source: EditableCollectionPage) {
  return !source.filter || source.visibility !== 'unlisted';
}

// A separate read request for a paired host. The ordinary prompt never carries a list ID or predicate.
export function listReadRequest(source: EditableCollectionPage, entries: readonly OrderEntry[], ticket: string) {
  if (
    !admitsOrder(source) ||
    (entries.length > 0 && !supportsHostOrder(source)) ||
    entries.length > orderLimit ||
    entries.length === 1 ||
    entries.some(({ member }) => !collectionCopyId.test(member.id))
  )
    return null;
  const request = JSON.stringify({
    format: 'rezics.list-review/1',
    ticket,
    collectionId: source.id,
    revision: source.revision,
    visibility: source.visibility,
    scope: source.filter ? 'all-matches' : 'all-occurrences',
    ...(source.filter ? { filter: source.filter, filterReleaseKey: source.filterReleaseKey, sort: 'id' } : {}),
    view: 'BASIC',
    limit: LIBRARY_PAGE_LIMIT,
    returnEntries: entries.map(({ number, member }) => ({ number, memberId: member.id })),
  });
  return request.length <= handoffPromptLimit ? request : null;
}

/** A host can recommend a subset, but cannot extend the locally approved set or supply a native operand. */
export function readListSelection(context: ListContext, ticket: string, input: string) {
  if (input.length > inferenceReplyLimit) return;
  const value = parseTemplateJson(input);
  if (
    !value ||
    typeof value !== 'object' ||
    !('order' in value) ||
    !Array.isArray(value.order) ||
    value.order.length > orderLimit
  )
    return;
  const requested = new Set(
    value.order.map((row: unknown) => (row && typeof row === 'object' && 'number' in row ? row.number : undefined)),
  );
  const items = context.items.filter(({ number }) => requested.has(number));
  const reply = readHandoffReply(
    { version: 1, ticket, request: 'Review list order', context: { ...context, items } },
    value,
  );
  return reply?.kind === 'list' ? reply.order : undefined;
}
