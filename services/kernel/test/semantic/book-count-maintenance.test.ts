import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { BatchCommand, BatchWriteResult } from '@rezics/definitions/bulk';
import fixture from '../../../../specs/fixtures/imports/wikidata/entity.json';
import { GLOBAL } from '../../../../specs/imports-identity-driver.ts';
import { createSourceRegistration } from '../../../importer/src/providers/source-registry.ts';
import { openApiRuntime } from '../imports/api-runtime.ts';
import { importApiRequest } from '../imports/api-runtime-support.ts';
import { identitySupport } from '../imports/identity-fixture.ts';

const property = 'schema:wordCount';
const registration = createSourceRegistration('wikidata');
type Head = { candidate: string; head: number; sourceRevision: string };
const expected = ({ candidate, head, sourceRevision }: Head) => ({ candidate, head, sourceRevision });

function convert(id: string, revision: number, words: number, subjectId?: string) {
  const { type, rank, mainsnak } = fixture.claims.P31[0]!;
  const record = {
    id,
    type: 'item',
    lastrevid: revision,
    labels: fixture.labels,
    claims: {
      P31: [{ type, rank, mainsnak }],
      P6570: [
        {
          type: 'statement',
          rank: 'normal',
          mainsnak: {
            property: 'P6570',
            snaktype: 'value',
            datatype: 'quantity',
            datavalue: { type: 'quantity', value: { unit: '1', amount: `+${words}` } },
          },
        },
      ],
    },
  };
  return registration.convert(
    { external_id: id, record_revision: String(revision), record },
    { source: registration.source, ...(subjectId ? { subjectId } : {}) },
  ).proposals;
}

test('the claiming importer maintains untouched counts until stop or human takeover', async () => {
  const runtime = await openApiRuntime({
    batchRecords: 8,
    maxFields: 64,
    maxRecordBytes: 65536,
    workerStartup: 'on-demand',
  });
  try {
    const { identity, request } = runtime;
    const service = runtime.bulk.bearer;
    const support = identitySupport(identity);
    const actions = ['statement:propose', 'context:accept', 'subject:batch_write', 'source_fence:read'];
    const grant = await request(
      '/v1/grants',
      { resource: GLOBAL, subject: { kind: 'account', id: identity.ordinary.accountId }, actions, valid: '(,)' },
      support.managementBearer,
    );
    expect(grant.status).toBe(201);
    const editor = await support.issue(identity.ordinary.accountId, [...actions, 'subject:create', 'subject:read']);

    async function batch(command: BatchCommand, bearer = service, status = 201) {
      const reply = await request('/v1/subjects:batchWrite', { commands: [command] }, bearer);
      expect(reply.status).toBe(200);
      const [result] = ((await reply.json()) as BatchWriteResult).results;
      expect(result?.status, JSON.stringify(result)).toBe(status);
      return result && 'value' in result ? result.value : null;
    }
    async function book(id: string, bearer = service) {
      const bound = await batch(convert(id, 1, 1450)[0]!, bearer);
      if (!bound || !('id' in bound)) throw new Error('Expected a bound Book');
      const subject = bound.id;
      const path = `/v1/subjects/${subject}`;
      function proposal(revision: number, amount: number) {
        const command = convert(id, revision, amount, subject).find(
          (item) => item.op === 'propose' && item.statement.property.id === property,
        );
        if (command?.op !== 'propose') throw new Error('Missing P6570 proposal');
        return command;
      }
      const { source, statement } = proposal(1, 1450);
      const start = { action: 'start', source, statement, expected: null };
      async function maintain(body: unknown, status = 200, key = randomUUID()) {
        const reply = await request(`${path}/counts:maintain`, body, service, key);
        const value = await reply.json();
        expect(reply.status, JSON.stringify(value)).toBe(status);
        return value as Head & { active: boolean; revision: number };
      }
      async function visible(options?: { maintained: string | null }) {
        const reply = await request(options ? `${path}?includeCountMaintenance=true` : path, undefined, editor.bearer);
        expect(reply.status).toBe(200);
        const page = (await reply.json()) as {
          subject: { statements: Record<string, unknown[]> };
          maintainedWordCount?: string;
        };
        if (options?.maintained) expect(page.maintainedWordCount).toBe(options.maintained);
        else expect(page).not.toHaveProperty('maintainedWordCount');
        return page.subject.statements[property] ?? [];
      }
      return { subject, path, start, proposal, maintain, visible };
    }

    const first = await book('Q571');
    const original = first.proposal(1, 1450);
    const pending = await batch(original);
    if (!pending || !('candidate' in pending)) throw new Error('Expected an ordinary pending candidate');
    expect(await first.visible({ maintained: null })).toEqual([]);
    const opened = await first.maintain(first.start);
    expect(opened).toMatchObject({ subject: first.subject, property, sourceRevision: '1', active: true });
    expect(opened.candidate).not.toBe(pending.candidate);
    expect(await first.visible({ maintained: opened.candidate })).toMatchObject([{ id: opened.candidate }]);
    const retract = (candidate: string) =>
      ({
        op: 'retract',
        subject: first.subject,
        source: original.source,
        references: original.statement.references,
        candidate,
        key: randomUUID(),
      }) as const;
    await batch(retract(opened.candidate), service, 409);
    await batch(retract(pending.candidate), service, 200);
    expect(await first.visible()).toMatchObject([{ id: opened.candidate }]);

    const { source, statement } = first.proposal(2, 1600);
    const update = { action: 'update', source, statement, expected: expected(opened) };
    const key = randomUUID();
    const updated = await first.maintain(update, 200, key);
    expect(updated.head).toBe(opened.head + 1);
    expect(await first.maintain(update, 200, key)).toEqual(updated);
    await first.maintain({ ...first.start, action: 'update', expected: expected(updated) }, 412);
    const updatedCount = [
      { id: updated.candidate, value: { content: { amount: '+1600' } }, references: statement.references },
    ];
    expect(await first.visible({ maintained: updated.candidate })).toMatchObject(updatedCount);
    const stop = { action: 'stop', source, statement: null, expected: expected(updated) };
    const stopped = await first.maintain(stop);
    expect(stopped).toMatchObject({ candidate: updated.candidate, head: updated.head + 1, active: false });
    const later = first.proposal(3, 1700);
    await first.maintain(
      { action: 'update', source: later.source, statement: later.statement, expected: expected(stopped) },
      412,
    );
    expect(await first.visible({ maintained: null })).toMatchObject(updatedCount);

    const second = await book('Q572');
    const initial = await second.maintain(second.start);
    async function patch(expectedCandidate: string, statement: unknown) {
      const body = { property, expectedCandidate, statement };
      const envelope = importApiRequest(runtime.origin, `${second.path}/counts`, body, editor.bearer);
      const response = await runtime.replay(new Request(envelope, { method: 'PATCH' }));
      expect(response.status).toBe(200);
      return (await response.json()) as { candidate: string | null };
    }
    const manual = await patch(initial.candidate, second.start.statement);
    if (!manual.candidate) throw new Error('Expected the editor to take over the same value');
    expect(manual.candidate).not.toBe(initial.candidate);
    const proposed = second.proposal(2, 1800);
    await second.maintain(
      { action: 'update', source: proposed.source, statement: proposed.statement, expected: expected(initial) },
      412,
    );
    expect(await second.visible({ maintained: null })).toMatchObject([
      { id: manual.candidate, value: { content: { amount: '+1450' } } },
    ]);
    expect((await patch(manual.candidate, null)).candidate).toBeNull();
    await second.maintain({ ...second.start, source: proposed.source, statement: proposed.statement }, 412);
    expect(await second.visible({ maintained: null })).toEqual([]);

    const third = await book('Q573');
    const decision = await batch(third.proposal(1, 1450));
    if (!decision || !('candidate' in decision)) throw new Error('Expected a candidate to reject');
    const rejected = await request(
      `${third.path}/candidates/${decision.candidate}:reject`,
      { context: GLOBAL.id, expected_head: null },
      editor.bearer,
    );
    expect(rejected.status).toBe(200);
    await third.maintain(third.start, 412);

    // Resolving a previously claimed external ID does not transfer control of the record.
    const other = await book('Q574', editor.bearer);
    expect(await batch(convert('Q574', 1, 1450)[0]!, service, 200)).toMatchObject({ id: other.subject });
    await other.maintain(other.start, 403);
    await identity.setBulkPermission(false);
    await first.maintain(update, 403, key);
  } finally {
    await runtime.close();
  }
}, 600_000);
