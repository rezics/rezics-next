import { expect, test } from 'bun:test';
import { createKernelClient, SESSION_HEADER } from '@rezics/client';
import { literaryFixture, literaryRelease, literaryWorkId } from '../../kernel/fake/catalogue-literary-profile';
import { countCommandInput, saveBookCounts, sendCountDrafts } from './book-count-submission';
import { countConflict, countIsCurrent, editCountStatement, maintainedCount, stageCountEstimate } from './book-counts';
import { factChanged, sealFacts, stageFact, type FactsCurrent } from './subject-facts';

const property = 'rezics:characterCount';
const candidate = '00000000-0000-4000-8000-000000000112';

function book(): FactsCurrent {
  return { ok: true, public: literaryFixture().publicRead(), release: literaryRelease, source: null };
}

test('An estimate stages one ordinary count, keeping the selected candidate and its sources on the original value', () => {
  const read = book();
  const empty = stageCountEstimate(read, property, 0)!;
  expect(empty).toMatchObject({
    source: null,
    baseline: null,
    countChange: 'set',
    statement: { value: { type: 'value', content: { amount: '+0', unit: '1' } } },
  });
  const words = 'schema:wordCount';
  const selection = read.public.subject.statements[words]!;
  const same = stageCountEstimate(read, words, 12000)!;
  expect(factChanged(same)).toBe(false);
  expect(same.statement.references).toHaveLength(1);
  const comparison = stageCountEstimate(read, words, 1000)!;
  expect(comparison.source).toBe(selection[0]!.id);
  expect(comparison.baseline).toEqual(same.statement);
  expect(comparison.statement.references).toEqual([]);
  expect(comparison.command).toBeUndefined();
  expect(selection[0]!.references).toHaveLength(1);
  read.public.subject.statements[words] = [...selection, { ...selection[0]!, id: candidate }];
  expect(stageCountEstimate(read, words, 1000)).toBeNull();
});

test('An absent count accepts zero. A clear names the exact selection and never retries over another edit.', async () => {
  const read = book();
  const draft = stageFact(read, property, null)!;
  draft.countChange = 'set';
  draft.statement.value = { type: 'value', content: { amount: '+0', unit: '1' } };
  const sealed = sealFacts(literaryWorkId, literaryRelease, [draft]);
  const changed = book();
  const statements = changed.public.subject.statements;
  const value = {
    ...statements['schema:wordCount']![0]!,
    property: { id: property, data_type: 'quantity' as const },
    id: candidate,
    value: draft.statement.value,
    references: [],
  };
  statements[property] = [value];
  const receipt = { ok: true as const, property, candidate, revision: 1 };
  const sent: unknown[] = [];
  const added = await sendCountDrafts(read, sealed, async (command) => {
    sent.push(countCommandInput(command));
    return { results: [receipt], read: changed };
  });
  expect(sent[0]).toMatchObject({ changes: [{ expectedCandidate: null, statement: draft.statement }] });
  expect(added!.apply(sealed)).toEqual([]);
  expect(countIsCurrent(changed, receipt)).toBe(true);
  const clear = stageFact(changed, property, candidate)!;
  clear.countChange = 'clear';
  const removing = sealFacts(literaryWorkId, literaryRelease, [clear]);
  const latest = structuredClone(changed);
  latest.public.subject.statements[property]![0]!.id = crypto.randomUUID();
  const refused = await sendCountDrafts(changed, removing, async (command) => {
    sent.push(countCommandInput(command));
    return { results: [{ ok: false, reason: 'stale' }], read: latest };
  });
  expect(sent).toHaveLength(2);
  expect(sent[1]).toMatchObject({ changes: [{ expectedCandidate: candidate, statement: null }] });
  const retained = refused!.apply(removing)[0]!;
  expect(retained.source).toBe(candidate);
  expect(countConflict(latest, retained)).toBe(true);
  expect(countIsCurrent(latest, receipt)).toBe(false);
  expect(countIsCurrent(latest, { ...receipt, candidate: null })).toBe(false);
  expect(countIsCurrent(read, { ...receipt, candidate: null })).toBe(true);
});

test('A cited number can be kept explicitly only while that selection is maintained. Retry preserves the assertion.', async () => {
  const read = book();
  const words = 'schema:wordCount';
  const source = read.public.subject.statements[words]![0]!.id;
  const draft = stageFact(read, words, source)!;
  draft.countChange = 'set';
  expect(maintainedCount(read, words, source)).toBe(false);
  read.public.maintainedWordCount = source;
  expect(maintainedCount(read, words, source)).toBe(true);
  expect(sealFacts(literaryWorkId, read.release, [draft])[0]?.command).toBeUndefined();
  draft.countChange = 'keep';
  const stopped = structuredClone(read);
  delete stopped.public.maintainedWordCount;
  expect(countConflict(stopped, draft)).toBe(true);
  const sealed = sealFacts(literaryWorkId, read.release, [draft]);
  const sent: unknown[] = [];
  const lost = await sendCountDrafts(read, sealed, async (command) => {
    sent.push(countCommandInput(command));
    return { results: [{ ok: false, reason: 'uncertain' }] };
  });
  const retry = sealFacts(literaryWorkId, read.release, lost!.apply(sealed));
  const saved = await sendCountDrafts(read, retry, async (command) => {
    sent.push(countCommandInput(command));
    return { results: [{ ok: true, property: words, candidate, revision: 2 }] };
  });
  expect(sent).toHaveLength(2);
  expect(sent[0]).toMatchObject({ changes: [{ expectedCandidate: source, statement: draft.baseline }] });
  expect(sent[1]).toEqual(sent[0]);
  expect(saved!.receipts[0]?.endedMaintenance).toBe('keep');
});

test('Changing a number detaches only inherited citations and retyping the original leaves a quiet draft', () => {
  const read = book();
  const words = 'schema:wordCount';
  const draft = stageFact(read, words, read.public.subject.statements[words]![0]!.id)!;
  draft.countChange = 'set';
  const replace = (item: typeof draft, amount: string) =>
    editCountStatement(item, {
      ...item.statement,
      value: { type: 'value', content: { amount, unit: '1' } },
    });
  const changed = replace(draft, '+0');
  expect(changed.statement.references).toEqual([]);
  const restored = replace(changed, '+12000');
  expect(factChanged(restored)).toBe(false);
  const updated = structuredClone(draft.statement.references[0]!);
  updated.parts[0]!.value = { type: 'value', content: 'https://example.org/correction' };
  const edited = editCountStatement(restored, {
    ...restored.statement,
    references: [...restored.statement.references, updated],
  });
  expect(replace(edited, '+13500').statement.references).toEqual([updated]);
  const revised = editCountStatement(changed, { ...changed.statement, references: [updated] });
  expect(replace(revised, '+12000').statement.references).toEqual([updated]);
});

test('A proposal receipt cannot establish a current count, even with the same candidate ID', async () => {
  const read = book();
  const draft = stageFact(read, property, null)!;
  draft.statement.value = { type: 'value', content: { amount: '+1400000', unit: '1' } };
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(new Request(input, init));
        return Response.json({ candidate, revision: 2 }, { status: 201, headers: { [SESSION_HEADER]: 'session' } });
      },
      { preconnect() {} },
    ),
  });
  const key = crypto.randomUUID();
  const result = await saveBookCounts(client, 'Bearer fixture', {
    id: literaryWorkId,
    changes: [{ property, expectedCandidate: null, key, statement: draft.statement }],
  });
  expect(calls).toHaveLength(1);
  expect(calls[0]!.method).toBe('PATCH');
  expect(new URL(calls[0]!.url).pathname).toBe(`/v1/subjects/${literaryWorkId}/counts`);
  expect(calls[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(key));
  expect(result).toEqual({ results: [{ ok: false, reason: 'uncertain' }] });
});
