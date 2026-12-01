import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { type BatchWriteRequest } from '@rezics/definitions/bulk';
import {
  CrossMediaGraph,
  graphEdgeCommandKey,
  type GraphEdgeDraft,
} from '../src/dev-fixtures/seed/cross-media-bindings.ts';
import { createImportTransport } from '../src/api/import-client.ts';
import {
  formatSeedFailure,
  remainingRequestFromPreparedCommand,
  seedBatchRemainingRequest,
} from '../src/dev-fixtures/seed/seed-remaining-request.ts';
import { captureShowcaseCommands, ShowcaseJournal } from '../src/dev-fixtures/showcase/showcase-journal.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('seed graph failure keeps the refused Episode receipt ahead of another prepared command', async () => {
  const db = new Database(':memory:');
  const journal = new ShowcaseJournal(':memory:');
  try {
    const graph = new CrossMediaGraph(db);
    const transport = createImportTransport({
      origin: 'https://kernel.test',
      tokenProvider: async () => 'fixture-token',
      fetch: (async (request: Request) => {
        expect(request.headers.get('authorization')).toBe('Bearer fixture-token');
        const {
          commands: [command],
        } = (await request.json()) as BatchWriteRequest;
        expect(command).toMatchObject({
          op: 'propose',
          source: { external_id: 'episode:150205', converter_revision: 'cross-media-entities@1' },
          statement: { property: { id: 'schema:isPartOf' } },
        });
        journal.prepareCommand({
          ...command!,
          key: '000:other',
          source: { ...command!.source, external_id: 'episode:150204' },
        });
        return Response.json({
          results: [
            {
              key: command!.key,
              status: 503,
              problem: {
                type: 'https://rezics.com/problems/transaction_retry_exhausted',
                title: 'Transaction retry exhausted',
                status: 503,
                code: 'transaction_retry_exhausted',
                retryable: true,
                phase: 'transaction_body',
                detail: 'private reply',
              },
            },
          ],
        });
      }) as typeof fetch,
      maxAttempts: 1,
    });
    const port = captureShowcaseCommands(transport, journal);
    graph.remember([
      {
        source: 'bangumi',
        alias: 'bangumi_cross_media',
        table: 'episode',
        holder: 'episode:150205',
        target: '233',
        property: 'schema:isPartOf',
        url: 'https://bgm.tv/ep/150205',
        membership: 'referenced',
        record: { id: 150205, subject_id: 233, name: 'private provider title' },
        fields: ['id', 'subject_id'],
        qualifiers: [{ property: 'schema:position', content: 2 }],
      },
    ]);
    let failure: unknown;
    try {
      await graph.deliver({
        claim: ({ external_id }) => ({ state: 'bound', subject: id(external_id === '233' ? 1 : 2) }),
        nativeType: () => undefined,
        currentRelationEndpoint: async () => 'current',
        fence: async () => ({ fenced: false, securityRevision: null }),
        batch: port.batch,
      });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(Error);
    const prepared = journal.preparedCommands();
    expect(prepared.map(({ command }) => command.source.external_id)).toEqual(['episode:150204', 'episode:150205']);
    const line = formatSeedFailure(failure, remainingRequestFromPreparedCommand(prepared[0]!.command));
    expect(line).toContain('status=503');
    expect(line).toContain('problem=transaction_retry_exhausted');
    expect(line).toContain('episode:150205');
    expect(line).toContain('transition=batch-receipt reason=command-refused');
    expect(line).toContain('transaction_phase=transaction_body');
    expect(line).not.toMatch(/episode:150204|private|fixture-token/);
  } finally {
    journal.close();
    db.close();
  }
});

test('an Episode position stays literal when the same provider key names a Book', async () => {
  using db = new Database(':memory:');
  const graph = new CrossMediaGraph(db);
  const draft: GraphEdgeDraft = {
    source: 'bangumi',
    alias: 'bangumi_cross_media',
    table: 'episode',
    holder: 'episode:150204',
    target: '10380',
    property: 'schema:isPartOf',
    url: 'https://bgm.tv/ep/150204',
    membership: 'referenced',
    record: { id: 150204, subject_id: 10380, sort: 25 },
    fields: ['episode.id', 'episode.subject_id', 'episode.sort'],
    qualifiers: [{ property: 'schema:position', content: '26' }],
  };
  graph.remember([draft]);
  const subjects = new Map([
    [draft.holder, id(1)],
    [draft.target, id(2)],
    ['26', id(3)],
  ]);
  await graph.deliver({
    claim: ({ external_id }) => ({ state: 'bound', subject: subjects.get(external_id)! }),
    nativeType: () => undefined,
    currentRelationEndpoint: async () => 'current',
    fence: async () => ({ fenced: false, securityRevision: null }),
    async batch({ commands: [command] }) {
      expect(command).toMatchObject({
        key: graphEdgeCommandKey(draft),
        subject: id(1),
        statement: {
          property: { id: 'schema:isPartOf' },
          value: { type: 'value', content: id(2) },
          qualifiers: [{ property: { id: 'schema:position' }, value: { type: 'value', content: '26' } }],
        },
      });
      return { results: [{ key: command!.key, status: 201, value: { candidate: id(4), revision: 2 } }] };
    },
  });
});

function releaseEdge(holder: string): GraphEdgeDraft {
  return {
    source: 'vndb',
    alias: 'vndb_cross_media',
    table: 'releases_vn',
    holder,
    target: 'v1',
    property: 'schema:exampleOfWork',
    url: `https://vndb.org/${holder}`,
    membership: 'referenced',
    record: { id: holder, vid: 'v1', rtype: 'complete' },
    fields: ['releases_vn.id'],
  };
}

test('graph resolves uncertain commits with their sealed commands within the page attempt limit', async () => {
  using db = new Database(':memory:');
  const graph = new CrossMediaGraph(db);
  const drafts = ['r13', 'r14', 'r15', 'r16'].map(releaseEdge);
  graph.remember(drafts);
  const journal = new ShowcaseJournal(':memory:');
  const order = graph.planned();
  const failures: Record<string, [number, string]> = {
    r13: [503, 'deadline_exceeded'],
    r14: [500, 'internal_error'],
    r15: [403, 'forbidden'],
  };
  const sends: string[] = [];
  const transport = createImportTransport({
    origin: 'https://kernel.test',
    tokenProvider: async () => 'fixture-token',
    maxAttempts: 2,
    sleep: async () => {},
    fetch: (async (request: Request) => {
      const body = await request.text();
      sends.push(body);
      const { commands } = JSON.parse(body) as BatchWriteRequest;
      return Response.json({
        results: commands.map(({ key, source: { external_id } }) => {
          if (external_id === 'r16' || (external_id === 'r13' && sends.length > 1))
            return { key, status: 201, value: { candidate: id(Number(external_id.slice(1))), revision: 1 } };
          const [status, code] = failures[external_id]!;
          return {
            key,
            status,
            problem: {
              type: `https://rezics.com/problems/${code}`,
              title: code,
              status,
              code,
              retryable: status === 503,
              effect_status: status === 403 ? 'not_applied' : 'unknown',
              ...(status === 403 ? {} : { failure_stage: 'transaction_commit' }),
            },
          };
        }),
      });
    }) as typeof fetch,
  });
  try {
    await expect(
      graph.deliver({
        claim: ({ external_id }) => ({ state: 'bound', subject: id(Number(external_id.slice(1))) }),
        nativeType: () => undefined,
        currentRelationEndpoint: async () => 'current',
        fence: async () => ({ fenced: false, securityRevision: null }),
        batch: captureShowcaseCommands(transport, journal).batch,
      }),
    ).rejects.toThrow('Cross-media graph batch failed');
    const commands = graph.evidence(order).map(({ command }) => command!);
    expect(sends).toEqual([
      JSON.stringify({ commands }),
      JSON.stringify({ commands: commands.filter(({ source }) => ['r13', 'r14'].includes(source.external_id)) }),
    ]);
    const keys = drafts.map(graphEdgeCommandKey);
    expect(journal.acknowledgedCommand(keys[0]!)?.candidateId).toBe(id(13));
    expect(journal.acknowledgedCommand(keys[3]!)?.candidateId).toBe(id(16));
    expect(
      journal
        .preparedCommands()
        .map(({ command }) => command.key)
        .sort(),
    ).toEqual([keys[1]!, keys[2]!].sort());
  } finally {
    journal.close();
  }
});

test('graph delivery keeps sealed order and skips acknowledged proposal pages on reopen', async () => {
  const db = new Database(':memory:');
  try {
    const graph = new CrossMediaGraph(db);
    const drafts = Array.from({ length: 66 }, (_, i) => releaseEdge(`r${i + 100}`));
    graph.remember(drafts);
    const keys = graph.planned().map(graphEdgeCommandKey);
    const expectedPages = Array.from({ length: Math.ceil(keys.length / 8) }, (_, page) =>
      keys.slice(page * 8, (page + 1) * 8),
    );
    const pages: string[][] = [];
    let interrupted = true;
    const deadline = new Error('fixture transport interrupted');
    const deliver = () =>
      graph.deliver({
        claim: ({ external_id }) => ({ state: 'bound', subject: id(Number(external_id.slice(1))) }),
        nativeType: () => undefined,
        currentRelationEndpoint: async () => 'current',
        fence: async () => ({ fenced: false, securityRevision: null }),
        async batch({ commands }) {
          pages.push(commands.map(({ key }) => key));
          if (interrupted && pages.length === 2) throw deadline;
          return {
            results: commands.map(({ key }) => ({
              key,
              status: 201,
              value: { candidate: id(keys.indexOf(key) + 200), revision: 1 },
            })),
          };
        },
      });
    await expect(deliver()).rejects.toBe(deadline);
    expect(seedBatchRemainingRequest(deadline)).toMatchObject({ transition: 'batch-send', reason: 'request-failed' });
    expect(seedBatchRemainingRequest(deadline)?.externalId).toBeUndefined();
    expect(pages).toEqual(expectedPages.slice(0, 2));
    interrupted = false;
    await deliver();
    expect(pages.slice(2)).toEqual(expectedPages.slice(1));
    expect(graph.planned()).toEqual([]);
  } finally {
    db.close();
  }
});
