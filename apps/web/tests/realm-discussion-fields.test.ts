import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import * as v from 'valibot';
import { command, loadPolicy, savePolicy } from '../src/community/realm-management/discussion-fields/transport';
import {
  fieldIssue,
  matchesCurrentFields,
  parentOptions,
  recoverFields,
  removedOptions,
  type Field,
} from '../src/community/realm-management/discussion-fields/policy';

const realmId = crypto.randomUUID();
const target = { realmId, key: crypto.randomUUID(), subject: crypto.randomUUID(), policyRevision: 4 };
const section: Field = {
  id: crypto.randomUUID(),
  name: 'Section',
  source: 'assignment',
  required: true,
  maximum: 1,
  options: [{ id: crypto.randomUUID(), label: 'Announcements', managerOnly: true }],
};
const root = section.options[0]!;
const child = { id: crypto.randomUUID(), label: 'Meetings', managerOnly: false, parentId: root.id };
const other = { id: crypto.randomUUID(), label: 'Workshop', managerOnly: false, parentId: child.id };

test('a required field cannot rely on a restricted ancestor and removing a target leaves a rule to repair', () => {
  const field = { ...section, options: [root, child, other] };
  const topic: Field = {
    ...section,
    id: crypto.randomUUID(),
    name: 'Topic',
    required: false,
    options: [{ id: crypto.randomUUID(), label: 'News', managerOnly: false, restrictedWith: [other.id] }],
  };
  expect(parentOptions(field, root)).toEqual([]);
  expect(fieldIssue(field, [field, topic])).toBe('required');
  expect(fieldIssue(topic, [field, topic])).toBeNull();
  const replacement = { ...field, options: [root, child, { ...other, id: crypto.randomUUID() }] };
  expect(removedOptions([field, topic], [replacement, topic])).toEqual([{ field, value: other }]);
  expect(fieldIssue(topic, [replacement, topic])).toBe('dependency');

  const news = topic.options[0]!;
  const rule = (restrictedWith: string[]) => ({ ...topic, options: [{ ...news, restrictedWith }] });
  const sibling = { id: crypto.randomUUID(), label: 'Books', managerOnly: false };
  const limited = { ...field, options: [...field.options, sibling] };
  const possible = rule([root.id, other.id]);
  expect(fieldIssue(possible, [possible, limited])).toBeNull();
  const needsTwo = rule([root.id, other.id, sibling.id]);
  expect(fieldIssue(needsTwo, [needsTwo, { ...limited, maximum: 2 }])).toBeNull();
  expect(fieldIssue(needsTwo, [needsTwo, limited])).toEqual({
    option: needsTwo.options[0],
    field: limited,
    required: 2,
  });
});

test('an unavailable Subject is removable, but cannot become an empty field write or be inferred from a missing name', async () => {
  const blank = { id: crypto.randomUUID(), managerOnly: true };
  const hidden: Field = { ...section, source: 'approval', required: false, options: [blank] };
  const page = { realmId, canManage: true, coverage: 'current', policyRevision: 4, fields: [hidden], subjects: [] };
  const client = createKernelClient('https://kernel.test', {
    fetch: async (url, init) => {
      const request = new Request(url, init);
      const path = new URL(request.url);
      if (path.pathname !== '/v1/realms/' + realmId + '/discussionClassifications' || path.search !== '?fieldsOnly=yes')
        return new Response(null, { status: 400 });
      return Response.json(page);
    },
  });
  const read = () => loadPolicy(client, realmId, new AbortController().signal);
  expect(await read()).toMatchObject({ kind: 'ready', policy: { fields: [hidden] } });
  expect(v.is(command, { ...target, fields: [hidden] })).toBe(false);
  expect(v.is(command, { ...target, fields: [] })).toBe(true);
  page.coverage = 'incomplete';
  expect(await read()).toEqual({ kind: 'unavailable' });
  page.coverage = 'current';
  hidden.options = [{ ...blank, subjectId: crypto.randomUUID() }];
  expect(await read()).toEqual({ kind: 'unavailable' });
  page.canManage = false;
  expect(await read()).toEqual({ kind: 'denied' });
});

test('repair keeps same-revision edits, removals and links but clears unconfirmed Subjects and notes', () => {
  const removed = { id: crypto.randomUUID(), managerOnly: true };
  const hidden = { id: crypto.randomUUID(), managerOnly: false };
  const retained = { id: crypto.randomUUID(), managerOnly: false, subjectId: crypto.randomUUID() };
  const current = {
    policyRevision: target.policyRevision,
    fields: [{ ...section, options: [removed, hidden, retained] }],
    subjects: [{ id: retained.subjectId, name: 'First edition', type: 'bf:Instance' }],
  };
  const added = { id: crypto.randomUUID(), managerOnly: true, parentId: hidden.id };
  const options = [
    { ...hidden, subjectId: crypto.randomUUID(), description: 'Old edition' },
    { ...retained, description: 'Updated note' },
    { ...added, subjectId: crypto.randomUUID(), description: 'Unconfirmed edition' },
    { ...child, parentId: added.id },
  ];
  const draft = [{ ...section, name: 'Renamed', options }];
  expect(recoverFields(draft, target.policyRevision - 1, current)).toBeNull();
  const repaired = recoverFields(draft, target.policyRevision, current)!;
  expect(repaired).toEqual([{ ...draft[0], options: [hidden, options[1], added, options[3]] }]);
  expect(removedOptions(current.fields, repaired)).toEqual([{ field: current.fields[0], value: removed }]);
  expect(v.is(command, { ...target, fields: repaired })).toBe(false);
});

test('a reread matches rebound option IDs only when every existing identity and rule survives', () => {
  const parent = { ...child, parentId: root.id };
  const options = [root, parent, other];
  const topic: Field = {
    ...section,
    id: crypto.randomUUID(),
    name: 'Topic',
    required: false,
    options: [{ id: crypto.randomUUID(), label: 'Reading', managerOnly: true, restrictedWith: [other.id] }],
  };
  const draft = [{ ...section, required: false, options }, topic];
  const assignedParent = { ...parent, id: crypto.randomUUID() };
  const assignedOther = { ...other, id: crypto.randomUUID(), parentId: assignedParent.id };
  const assigned: Field[] = [
    { ...section, required: false, options: [root, assignedParent, assignedOther] },
    {
      ...topic,
      id: crypto.randomUUID(),
      options: [{ ...topic.options[0]!, id: crypto.randomUUID(), restrictedWith: [assignedOther.id] }],
    },
  ];
  expect(matchesCurrentFields([section], draft, assigned)).toBe(true);
  assigned[1]!.options[0]!.restrictedWith = [root.id];
  expect(matchesCurrentFields([section], draft, assigned)).toBe(false);
  assigned[1]!.options[0]!.restrictedWith = [assignedOther.id];
  assigned[0]!.id = crypto.randomUUID();
  expect(matchesCurrentFields([section], draft, assigned)).toBe(false);
});

test('a field write carries only its revision and policy, and a stale revision requires a fresh read', async () => {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json({ code: 'conflict' }, { status: 409 });
    },
  });
  expect(await savePolicy(client, { ...target, fields: [] })).toEqual({ kind: 'conflict' });
  expect(calls).toHaveLength(1);
  const request = calls[0]!;
  expect(request.method).toBe('PUT');
  expect(new URL(request.url).pathname).toBe('/v1/realms/' + realmId + '/discussionFields');
  expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(target.key));
  expect(await request.json()).toEqual({ policyRevision: 4, fields: [] });
});
