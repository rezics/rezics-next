import {
  handoffPrompt,
  isAgentHandoff,
  proposeHandoff,
  readHandoffReply,
  type AgentHandoff,
} from '@rezics/operations/agent-handoff';
import { inferencePrompt, isInferenceTask } from '@rezics/operations/inference';
import { expect, mock, test } from 'bun:test';
import { buildCollectionMemberEditPlan } from '../src/library/collections/editor/collection-member-edit-plan';
import type { EditableCollectionPage } from '../src/library/collections/reader/collection-load';
import { librarySubject, subjectSummary } from './factories/subjects';

mock.module('cloudflare:workers', () => ({ env: {} }));
const {
  draftOrder,
  listContext,
  listOrderTask,
  listReadRequest,
  orderEntries,
  placeOrder,
  readHostedOrder,
  readListSelection,
  sameOrderWindow,
} = await import('../src/library/collections/editor/list-order');

const ticket = '01'.repeat(16);
const other = '02'.repeat(16);
const work = librarySubject();
const namesake = { ...work, id: '019a0000-0000-7000-8000-000000000099' };
const members = Array.from({ length: 100 }, (_, index) => ({
  id: '019a0000-0000-7000-8000-' + String(101 + index).padStart(12, '0'),
  subject: index % 2 === 1 && index < 34 ? work : namesake,
  addedAt: '2026-12-20T12:00:00Z',
  note: 'Private note ' + index,
}));
const page: EditableCollectionPage = {
  id: '019a0000-0000-7000-8000-000000000001',
  title: 'Winter seminar',
  description: null,
  curator: null,
  visibility: 'private',
  updatedAt: '2026-12-30T12:00:00Z',
  memberCount: 300,
  members,
  firstPage: false,
  cursor: 'second-window',
  next: 'third-window',
  following: null,
  memberState: 'ready',
  publicExport: false,
  revision: 24,
  provenance: { mode: 'session', viewerId: 'reader', request: 'owner-second' },
  viewerActions: {
    state: 'ready',
    actions: [{ action: 'collection:update', operations: ['collection.update', 'collection_member.move'] }],
  },
};
const filtered: EditableCollectionPage = {
  ...page,
  members: [],
  memberCount: null,
  filterActive: true,
  filter: { statement: { property: 'schema:keywords', in: ['019a0000-0000-7000-8000-000000000010'] } },
  filterReleaseKey: 'release',
  filteredMembers: [{ subject: work, subjectId: work.id }],
};
const item = (number: number) => ({ number, uncertain: true, reason: 'A repeat may benefit from more space.' });

test('17 matching occurrences beyond the first 100 keep distinct slots and notes through partial adoption and native move planning', () => {
  const entries = orderEntries(filtered, page.members);
  const context = listContext(page.revision, entries);
  const handoff: AgentHandoff = { version: 1, ticket, request: 'Space these out', context };
  expect(context.items).toHaveLength(17);
  const prompt = handoffPrompt(handoff);
  for (const excluded of [
    'Private note',
    page.id,
    work.id,
    members[1]!.id,
    'schema:keywords',
    'second-window',
    'Winter seminar',
  ])
    expect(prompt).not.toContain(excluded);
  const order = entries.map(({ number }) => item(number)).reverse();
  const reply = proposeHandoff(handoff, { kind: 'list', order })!;
  expect(readHandoffReply(handoff, reply)).toEqual({ kind: 'list', order });
  expect(readHandoffReply(handoff, { ...reply, ticket: other })).toBeNull();
  expect(proposeHandoff(handoff, { kind: 'list', order: [...order.slice(1), item(2)] })).toBeNull();
  expect(proposeHandoff(handoff, { kind: 'list', order: [...order.slice(1), item(3)] })).toBeNull();
  const adopted = placeOrder(entries, order, new Set([2, 34]));
  const draft = draftOrder(page.members, adopted, false)!;
  expect(draft.members[1]).toBe(members[33]!);
  expect(draft.members[33]).toBe(members[1]!);
  expect(draft.members.slice(2, 33)).toEqual(members.slice(2, 33));
  expect(buildCollectionMemberEditPlan(page.members, draft.members, false, draft.moved)).toEqual([
    { kind: 'move', memberId: members[33]!.id, after: members[0]!.id },
    { kind: 'move', memberId: members[1]!.id, after: members[32]!.id },
  ]);
  expect(draftOrder([...page.members].reverse(), adopted, false)).toBeUndefined();
  const first = orderEntries(page, page.members).slice(0, 2);
  expect(draftOrder(page.members, placeOrder(first, [item(2), item(1)], new Set([1, 2])), false)).toBeUndefined();
});

test('Wallet only receives checked numbered titles and requires the full local handoff before drafting', () => {
  const selected = orderEntries(filtered, members).filter(({ number }) => [2, 10, 34].includes(number));
  const context = listContext(page.revision, selected);
  // A caller can accidentally pass the richer rows to a projection that expects only titles.
  const task = listOrderTask({ ...context, items: selected }, ' Separate repeats. ', ticket)!;
  expect(task).toEqual({ purpose: 'list_order', ticket, request: 'Separate repeats.', items: context.items });
  expect(task.items.map(({ number }) => number)).toEqual([2, 10, 34]);
  const rich = { ...task, items: selected, collectionId: page.id, filter: filtered.filter };
  expect(inferencePrompt(rich)).toBe(inferencePrompt(task));
  expect(inferencePrompt(task)).toContain(JSON.stringify({ request: task.request, items: context.items }, null, 2));
  expect(inferencePrompt(task)).not.toContain('revision');
  for (const wrong of [
    rich,
    { ...task, items: selected },
    { ...task, items: task.items.slice(1, 2) },
    { ...task, items: task.items.toReversed() },
    { ...task, items: [...task.items, task.items[2]] },
    {
      ...task,
      items: orderEntries(page, members)
        .slice(0, 21)
        .map(({ number, title }) => ({ number, title })),
    },
    { ...task, items: [task.items[0], { number: 101, title: 'A later page' }] },
    { ...task, request: 'See https://example.invalid/list' },
    { ...task, items: [task.items[0], { number: 7, title: 'https://example.invalid/private' }] },
  ])
    expect(isInferenceTask(wrong)).toBe(false);

  const order = [item(34), item(2), item(10)];
  const reply = { version: 1, ticket, kind: 'list', order };
  const proposal = readHostedOrder(task, page.revision, JSON.stringify(reply))!;
  expect(proposal).toEqual(order);
  for (const wrong of [
    { ...reply, ticket: other },
    { ...reply, order: order.slice(0, 2) },
    { ...reply, order: [item(2), item(34), item(34)] },
    { ...reply, order: [item(2), item(34), item(4)] },
    { ...reply, order: [item(2), item(34), { number: 10, reason: 'Sure' }] },
    { ...reply, memberId: members[1]!.id },
  ])
    expect(readHostedOrder(task, page.revision, JSON.stringify(wrong))).toBeUndefined();
  const placements = placeOrder(selected, proposal, new Set([2, 34]));
  const draft = draftOrder(members, placements, false)!;
  expect(draft.members[1]).toBe(members[33]!);
  expect(draft.members[9]).toBe(members[9]!);
  expect(draft.moved).toEqual(new Set([members[1]!.id, members[33]!.id]));
});

test('a whole-filter read starts before the displayed cursor and can return only an approved subset for this ticket', () => {
  const entries = orderEntries(filtered, page.members);
  const context = listContext(page.revision, entries);
  const request = JSON.parse(listReadRequest(filtered, entries, ticket)!);
  expect(request).toMatchObject({
    scope: 'all-matches',
    collectionId: page.id,
    revision: page.revision,
    filter: filtered.filter,
    sort: 'id',
    limit: 100,
    view: 'BASIC',
    filterReleaseKey: 'release',
  });
  expect(request.returnEntries[0]).toEqual({ number: 2, memberId: members[1]!.id });
  expect(request).not.toHaveProperty('cursor');
  const read = JSON.parse(listReadRequest(filtered, [], ticket)!);
  expect(read).toEqual({ ...request, returnEntries: [] });
  expect(listReadRequest({ ...filtered, filterIgnored: ['schema:keywords'] }, entries, ticket)).toBeNull();
  expect(JSON.stringify(request)).not.toContain('Private note');
  const order = [item(34), item(4)];
  const reply = { version: 1, ticket, kind: 'list', order };
  expect(readListSelection(context, ticket, JSON.stringify(reply))).toEqual(order);
  expect(readListSelection(listContext(page.revision, []), ticket, JSON.stringify(reply))).toBeUndefined();
  expect(readHandoffReply({ version: 1, ticket, context, request: 'Suggest order' }, reply)).toBeNull();
  for (const invalid of [
    { ...reply, ticket: other },
    { ...reply, order: [item(34), item(3)] },
    { ...reply, order: [item(2), item(2)] },
    { ...reply, order: [item(2), { ...item(4), reason: 'move\u202e' }] },
    { ...reply, memberId: members[2]!.id },
  ])
    expect(readListSelection(context, ticket, JSON.stringify(invalid))).toBeUndefined();
  expect(
    isAgentHandoff({
      version: 1,
      ticket,
      request: 'Suggest order',
      context: listContext(page.revision, orderEntries(page, members).slice(0, 21)),
    }),
  ).toBe(false);
});

test('unlisted lists allow filtered counts but only unfiltered host requests can ask for an order', () => {
  const unlisted = { ...page, visibility: 'unlisted' as const };
  const matches = { ...filtered, visibility: 'unlisted' as const };
  const entries = orderEntries(matches, page.members);
  expect(JSON.parse(listReadRequest(unlisted, entries, ticket)!).returnEntries).toHaveLength(17);
  expect(JSON.parse(listReadRequest(matches, [], ticket)!)).toMatchObject({
    scope: 'all-matches',
    filter: filtered.filter,
    returnEntries: [],
  });
  expect(listReadRequest(matches, entries, ticket)).toBeNull();
});

test('a fresh owner read rejects a restarted cursor, retargeted entry, lost move grant or replaced filter at the same revision', () => {
  expect(sameOrderWindow(page, structuredClone(page))).toBe(true);
  expect(sameOrderWindow(page, { ...page, firstPage: true })).toBe(false);
  expect(sameOrderWindow(page, { ...page, provenance: { ...page.provenance!, viewerId: 'someone-else' } })).toBe(false);
  expect(sameOrderWindow(page, { ...page, revision: page.revision + 1 })).toBe(false);
  expect(sameOrderWindow(page, { ...page, viewerActions: { state: 'ready', actions: [] } })).toBe(false);
  expect(sameOrderWindow(page, { ...page, members: [{ ...members[0]!, subject: work }, ...members.slice(1)] })).toBe(
    false,
  );
  expect(sameOrderWindow(filtered, { ...filtered, filterReleaseKey: 'new' })).toBe(false);
  expect(sameOrderWindow(filtered, { ...filtered, filter: { type: { in: ['schema:Book'] } } })).toBe(false);
  expect(sameOrderWindow(filtered, { ...filtered, filteredMembers: [] })).toBe(false);
  expect(orderEntries(page, [{ ...members[0]!, subject: librarySubject(subjectSummary({ label: null })) }])).toEqual(
    [],
  );
});
