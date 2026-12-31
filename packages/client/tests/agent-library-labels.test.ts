import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { rezicsAgent, reviewAgentProposal, type AgentHost } from '@rezics/client/agent';
import { agentAccount } from './agent-token.ts';
import { json } from './recording-client.ts';

const origin = 'https://kernel.test';
const { accountId, token } = agentAccount(Bun.randomUUIDv7());
const sessionId = crypto.randomUUID();
const scopes = ['agent_library:read', 'agent_labels:write'];
const source = { id: Bun.randomUUIDv7(), name: 'Revisit', revision: 3 };
const target = { id: Bun.randomUUIDv7(), name: 'Reread', revision: 5 };
const directory = () => json(200, { labels: [source], next: null });
const approve = () => ({ confirmed: true, key: crypto.randomUUID() });

function desk(
  replies: (Response | null)[],
  options: { manual?: boolean; host?: AgentHost; discard?: boolean; grants?: string[] } = {},
) {
  const sent: Request[] = [];
  const fetcher = (async (input, init) => {
    sent.push(new Request(input, init));
    const response = replies.shift();
    if (!response) throw new Error('Missing reply');
    return response;
  }) as typeof fetch;
  const grants = options.grants ?? scopes;
  const agent = rezicsAgent({
    topics: ['library'],
    access: 'draft',
    allowDiscard: options.discard ?? true,
    host: options.host ?? { authorize: () => true },
    ...(options.manual
      ? { origin, accountId, token, fetch: fetcher }
      : {
          personalSession: {
            origin,
            accountId,
            sessionId,
            scopes: grants,
            clientId: PERSONAL_AGENT_CLIENT_ID,
            expiresAt: Date.now() + 60_000,
            isActive: () => true,
            allows: (operation: string) => personalAgentAllows(grants, operation),
            fetch: fetcher,
          },
        }),
  });
  return { ...agent, sent };
}

test('a wish label keeps its identity when a later label occupies its approved name', async () => {
  const created = { id: source.id, revision: 1 };
  const label = { ...created, name: 'Reread soon' };
  const replacement = { id: target.id, name: 'Wishlist', revision: 1 };
  const { call, sent } = desk([
    json(201, { label: created }),
    json(200, { labels: [label], next: 'more' }),
    json(200, { label: { id: source.id, revision: 2 } }),
    json(200, { labels: [replacement], next: null }),
  ]);
  const create = { ...approve(), name: ' Reread  soon ', purpose: 'wishlist' };
  expect(await call('library_label_create', create)).toEqual({
    receipt: created,
    current: label,
    verification: 'current',
  });
  expect(await sent[0]!.json()).toEqual({ name: create.name, purpose: 'wishlist' });
  expect(new URL(sent[1]!.url).searchParams.get('q')).toBe(label.name);
  const change = { ...approve(), labelId: created.id, revision: created.revision, name: replacement.name };
  expect(await call('library_label_rename', change)).toMatchObject({
    receipt: { id: created.id, revision: 2 },
    verification: 'changed',
    current: null,
  });
  expect(new URL(sent[2]!.url).pathname).toBe('/v1/libraryLabels/' + source.id);
  expect(await sent[2]!.json()).toEqual({ name: replacement.name, revision: 1 });
});

test('a private proposal skips duplicates and full Subjects and only the separately approved rule can assign', async () => {
  const subjectId = Bun.randomUUIDv7();
  const other = Bun.randomUUIDv7();
  const present = Bun.randomUUIDv7();
  const full = Bun.randomUUIDv7();
  const assignment = { id: crypto.randomUUID(), revision: 7 };
  const row = { ...assignment, subjectId, labelId: source.id };
  const page = (assignments: unknown[]) => json(200, { assignments, next: null });
  const reader = desk(
    [
      directory(),
      page([]),
      page([{ ...row, subjectId: present }]),
      page(
        Array.from({ length: 32 }, () => ({
          ...row,
          id: crypto.randomUUID(),
          subjectId: full,
          labelId: Bun.randomUUIDv7(),
        })),
      ),
      page([]),
      directory(),
    ],
    { grants: ['agent_library:read', 'agent_library:write'] },
  );
  const selection = { action: 'assign', label: source, subjectIds: [subjectId, present, full, other] };
  const result = (await reader.call('library_label_proposal', selection)) as {
    proposal: { rules: { tool: string; exact: Record<string, unknown> }[] };
  };
  expect(result).toMatchObject({
    skipped: [
      { subjectId: present, reason: 'already_assigned' },
      { subjectId: full, reason: 'capacity_limited' },
    ],
  });
  const [chosen, omitted] = result.proposal.rules;
  expect(chosen!.exact.key).not.toBe(omitted!.exact.key);
  await expect(reader.call(chosen!.tool, chosen!.exact)).rejects.toThrow('disabled');
  expect(reader.sent.map((request) => new URL(request.url).searchParams.get('limit'))).toEqual([
    '1', '33', '33', '33', '33', '1',
  ]);
  expect(reader.sent.every((request) => request.method === 'GET')).toBe(true);
  const writer = desk([directory(), json(200, { assignment }), page([row])], {
    host: { policy: { accountId, origin, sessionId, expiresAt: Date.now() + 60_000, rules: [chosen!] } },
  });
  expect(reviewAgentProposal(result.proposal, writer.tools)).toHaveLength(2);
  await expect(writer.call(omitted!.tool, omitted!.exact)).rejects.toThrow('approval');
  expect(await writer.call(chosen!.tool, chosen!.exact)).toMatchObject({ current: row, verification: 'current' });
  expect(writer.sent).toHaveLength(3);
  expect(new URL(writer.sent[1]!.url).pathname).toBe('/v1/libraryLabels/' + source.id + ':assign');
  expect(await writer.sent[1]!.json()).toEqual({ subjectId, expectedLabelRevision: source.revision });
});

test('a detach replays the same assignment guard for its removal header and restores only that revision', async () => {
  const subjectId = Bun.randomUUIDv7();
  const assignmentId = crypto.randomUUID();
  const expected = { subjectId, assignmentId, revision: 7 };
  const row = { subjectId, labelId: source.id, id: assignmentId, revision: 7 };
  const restored = { id: assignmentId, revision: 9 };
  const { call, sent } = desk([
    directory(),
    json(200, { assignments: [row], next: null }),
    directory(),
    json(200, { deleted: true }),
    json(200, { deleted: true }, { 'Library-Label-Assignment-Revision': '8' }),
    json(200, { assignment: restored }),
    json(200, { assignments: [{ ...row, ...restored }], next: null }),
  ]);
  const suggestion = (await call('library_label_proposal', {
    label: source,
    subjectIds: [subjectId],
    action: 'unassign',
  })) as { proposal: { rules: [{ tool: string; exact: Record<string, unknown> }] } };
  const [{ tool, exact }] = suggestion.proposal.rules;
  await expect(desk([], { discard: false }).call(tool, exact)).rejects.toThrow('disabled');
  await expect(call(tool, exact)).rejects.toThrow('Unconfirmed');
  const { receipt } = (await call(tool, exact)) as { receipt: Record<string, unknown> };
  expect(receipt).toEqual({ ...expected, labelId: source.id, revision: 8 });
  for (const request of sent.slice(3)) {
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(exact.key));
    expect(await request.json()).toEqual(expected);
  }
  expect(await call('library_label_assignment_restore', { ...receipt, ...approve() })).toMatchObject({
    verification: 'current',
    current: { ...row, ...restored },
  });
  expect(await sent[5]!.json()).toEqual({ ...expected, revision: 8 });
});

test('whole-label Trash and Undo stay on account hosts, with the label revision separate from assignments', async () => {
  const deletion = { ...approve(), labelId: source.id, revision: source.revision };
  const undo = { ...approve(), labelId: source.id, revision: 4 };
  const paired = desk([]);
  await expect(paired.call('library_label_delete', { ...deletion, allAssignmentsConfirmed: true })).rejects.toThrow(
    'disabled',
  );
  await expect(paired.call('library_label_restore', undo)).rejects.toThrow('disabled');
  const { call, sent } = desk(
    [
      json(200, { deleted: true }, { 'Library-Label-Revision': '4' }),
      json(200, { label: { id: source.id, revision: 5 } }),
    ],
    { manual: true },
  );
  await expect(call('library_label_delete', deletion)).rejects.toThrow();
  expect(await call('library_label_delete', { ...deletion, allAssignmentsConfirmed: true })).toEqual({
    receipt: { labelId: source.id, revision: 4 },
  });
  expect(await call('library_label_restore', undo)).toEqual({ receipt: { id: source.id, revision: 5 } });
  expect(new URL(sent[0]!.url).searchParams.get('revision')).toBe('3');
  expect(await sent[1]!.json()).toEqual({ revision: 4 });
});

const move = 'library_label_consolidation_';
const sourceLabelId = source.id;
const targetLabelId = target.id;
const header = { selection: 'a'.repeat(64), sourceLabel: source, targetLabel: target };
const selected = Array.from({ length: 5 }, () => ({
  subjectId: Bun.randomUUIDv7(),
  assignmentId: crypto.randomUUID(),
  revision: 6,
}));
const existing = { id: crypto.randomUUID(), revision: 11 };
const rows = selected.map((row, index) => ({
  selected: row,
  source: { id: row.assignmentId, revision: row.revision, effective: true },
  target: index ? null : { ...existing, effective: true },
  subjectBinding: String(index).repeat(66),
  outcome: index ? 'movable' : 'already_on_target',
}));
const selection = { sourceLabelId, targetLabelId, items: selected };
const firstPage = () => json(200, { ...header, items: rows.slice(0, 4), next: 'last' });
const finalPage = (changes = {}) => json(200, { ...header, items: rows.slice(4), next: null, ...changes });

test('one blocked fifth assignment prevents confirmation, and a changed parent invalidates earlier pages', async () => {
  const last = { ...rows[4]!, outcome: 'capacity_limited', subjectBinding: null };
  const { call, sent } = desk([
    firstPage(),
    finalPage({ items: [last] }),
    firstPage(),
    finalPage({ targetLabel: { ...target, revision: 6 } }),
  ]);
  await expect(call(move + 'review', { ...selection, items: [selected[0], selected[0]] })).rejects.toThrow();
  expect(await call(move + 'review', selection)).toEqual({
    observation: { ...header, items: [...rows.slice(0, 4), last] },
    command: null,
  });
  expect(await sent[1]!.json()).toEqual({ targetLabelId, items: selected, cursor: 'last', limit: 4 });
  await expect(call(move + 'review', selection)).rejects.toThrow('selection');
  expect(sent).toHaveLength(4);
});

test('a lost move never advances another row and a cancelled plan retries only its processing item', async () => {
  const confirmationId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 900_000).toISOString();
  const receipt = { confirmationId, expiresAt, status: 'active', itemCount: selected.length };
  const pending = selected.map((selected, item) => ({ selected, item, status: 'pending' }));
  const plan = { confirmationId, sourceLabelId, targetLabelId, expiresAt, status: 'active', items: pending };
  const moved = {
    ...pending[0]!,
    status: 'moved',
    targetUnchanged: true,
    targetAssignment: existing,
    sourceUnassignRevision: 7,
  };
  const after = { ...plan, items: [moved, ...pending.slice(1)] };
  const inFlight = { ...pending[1]!, status: 'processing' };
  const working = { ...plan, items: [moved, inFlight, ...pending.slice(2)] };
  const cancelled = { ...working, status: 'cancelled' };
  const partial = {
    ...inFlight,
    status: 'target_applied_source_retained',
    targetAssignment: { id: crypto.randomUUID(), revision: 1 },
    targetUnchanged: false,
  };
  const final = { ...cancelled, items: [moved, partial, ...pending.slice(2)] };
  const { call, sent } = desk([
    firstPage(),
    finalPage(),
    json(201, receipt),
    json(200, {
      ...plan,
      items: [{ ...pending[0]!, selected: { ...selected[0]!, revision: 7 } }, ...pending.slice(1)],
    }),
    json(200, plan),
    null,
    json(200, after),
    json(200, after),
    json(200, working),
    json(200, working),
    json(200, cancelled),
    json(200, cancelled),
    json(200, final),
    json(200, { ...final, items: [{ item: 0, status: 'inaccessible' }, ...final.items.slice(1)] }),
  ]);
  const { command } = (await call(move + 'review', selection)) as {
    command: { key: string; review: { evidence: typeof header & { items: typeof rows } } };
  };
  const confirm = { ...command, confirmed: true, removeSourceConfirmed: true };
  const changed = structuredClone(confirm);
  changed.review.evidence.items[4]!.subjectBinding = 'f'.repeat(66);
  await expect(call(move + 'confirm', changed)).rejects.toThrow('review');
  const { ticket } = (await call(move + 'confirm', confirm)) as {
    ticket: { plan: { keys: { apply: string[]; retry: string[]; cancel: string } } };
  };
  expect(await sent[2]!.json()).toEqual({ ...header, items: rows });
  const { keys } = ticket.plan;
  const next = { ticket, item: 0, key: keys.apply[0], confirmed: true };
  await expect(call(move + 'apply', { ...next, key: keys.retry[0] })).rejects.toThrow('key');
  await expect(call(move + 'apply', next)).rejects.toThrow('selection');
  await expect(call(move + 'apply', next)).rejects.toThrow('original key');
  const result = await call(move + 'apply', next);
  expect(result).toMatchObject({
    dispatched: false,
    result: {
      items: [{ ...moved, undo: { labelId: source.id, ...selected[0], revision: 7 } }, ...pending.slice(1)],
      next: { action: 'apply', item: 1 },
    },
  });
  expect(await call(move + 'apply', { ...next, item: 1, key: keys.apply[1] })).toMatchObject({
    result: { next: { action: 'retry', item: 1 } },
  });
  expect(await call(move + 'cancel', { ticket, key: keys.cancel, confirmed: true })).toMatchObject({
    result: { status: 'cancelled', next: { action: 'retry', item: 1 } },
  });
  expect(await call(move + 'retry', { ...next, item: 1, key: keys.retry[1] })).toMatchObject({
    result: { status: 'cancelled', items: final.items, next: null },
  });
  const read = (await call(move + 'result', { sourceLabelId, confirmationId })) as { items: unknown[] };
  expect(read.items[0]).toEqual({ item: 0, status: 'inaccessible' });
  expect(read.items[1]).toEqual(partial);
  const writes = sent.filter((request) => request.headers.has('idempotency-key'));
  expect(writes.map((request) => request.headers.get('idempotency-key'))).toEqual(
    [command.key, keys.apply[0], keys.apply[1], keys.cancel, keys.retry[1]].map((key) => JSON.stringify(key)),
  );
  expect(await writes[1]!.json()).toEqual({ confirmationId, item: 0 });
  expect(await writes[2]!.json()).toEqual({ confirmationId, item: 1 });
  expect(await writes[3]!.json()).toEqual({ confirmationId });
  expect(await writes.at(-1)!.json()).toEqual({ confirmationId, item: 1 });
});
