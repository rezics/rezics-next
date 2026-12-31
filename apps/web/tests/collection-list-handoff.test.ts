import {
  handoffPrompt,
  isAgentHandoff,
  proposeHandoff,
  readHandoffReply,
  type AgentHandoff,
} from '@rezics/operations/agent-handoff';
import { expect, mock, test } from 'bun:test';
import { buildCollectionMemberEditPlan } from '../src/library/collections/editor/collection-member-edit-plan';
import type { EditableCollectionPage } from '../src/library/collections/reader/collection-load';
import { librarySubject, subjectSummary } from './factories/subjects';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { draftOrder, listContext, listReadRequest, orderEntries, placeOrder, readListSelection, sameOrderWindow } =
  await import('../src/library/collections/editor/list-order');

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
