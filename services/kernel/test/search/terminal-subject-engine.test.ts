import { expect, test } from 'bun:test';
import { newId, partitionOf } from '../../src/route/route.ts';
import { createSubjectIndex, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch, type OpenSearch } from '../../src/search/opensearch.ts';
import { parseText, compileText } from '../../src/search/text.ts';
import { readTerminalPhysicalCut } from '../../src/search/terminal-postings.ts';
import { prepareTerminalSubjectWindow, readTerminalSubjectWindow } from '../../src/search/terminal-subject-window.ts';

test('a single ranked reader survives concurrent refresh, binds every examined row and distinguishes lookahead from EOF', async () => {
  const native = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `terminal-${crypto.randomUUID().slice(0, 8)}-`;
  const target = subjectIndexName(prefix, 1);
  const route = 321;
  const first = newId(route),
    second = newId(route);
  const put = (id: string, names: string[], type = 'schema:Book') =>
    native.request(
      'PUT',
      `/${target}/_doc/${id}`,
      { id, partition: partitionOf(route), security_revision: 1, names, name_sort: names[0], type },
      { query: { refresh: true } },
    );
  try {
    await createSubjectIndex(native, prefix, 1);
    await put(first, ['北海 Lucent']);
    await put(second, ['北海']);
    await native.request('POST', `/${target}/_flush`);
    const text = parseText('Lucent 北海');
    const compiled = compileText(text, { field: 'search_text', prefix: 't' });
    const plan = {
      filterDocument: undefined,
      text,
      query: compiled.query,
      boost: 'Lucent 北海',
      sort: 'relevance' as const,
      size: 5,
      pageSize: 2,
      generation: 1,
    };
    let ranked = 0;

    const changing: OpenSearch = {
      ...native,
      async request<T>(...args: Parameters<OpenSearch['request']>) {
        const answer = await native.request<T>(...args);
        if (
          args[1] === `/${target}/_search` &&
          typeof args[2] === 'object' &&
          args[2] !== null &&
          'highlight' in args[2] &&
          ++ranked
        )
          await put(newId(route), ['Another catalogue row']);
        return answer;
      },
    };
    const candidate = await prepareTerminalSubjectWindow(changing, prefix, target, plan, Date.now() + 20_000);
    expect(candidate).toBeDefined();
    const start = {};
    const measured = await candidate!.execute(start);
    if (!measured) throw new Error('Genuine finite lexical window was not completed');
    expect(ranked).toBe(1);
    expect(measured.hits.map((h) => h.id)).toEqual([first]);
    // The same actual searcher provided both the candidate and its ranked evidence.
    expect(
      readTerminalSubjectWindow(measured.receipt, start, target, candidate!.incarnation, plan)?.map((h) => h.id),
    ).toEqual([first]);
    expect(readTerminalSubjectWindow(measured.receipt, {}, target, candidate!.incarnation, plan)).toBeUndefined();
    expect(readTerminalSubjectWindow(measured.receipt, start, target, 'other', plan)).toBeUndefined();
    expect(
      readTerminalSubjectWindow(measured.receipt, start, target, candidate!.incarnation, { ...plan, pageSize: 1 }),
    ).toBeUndefined();
    expect(readTerminalSubjectWindow({}, start, target, candidate!.incarnation, plan)).toBeUndefined();
    await expect(candidate!.execute(start)).rejects.toThrow();
    const byType = {
      ...plan,
      filterDocument: { type: { in: ['schema:Movie'] } },
    };
    const filtered = await prepareTerminalSubjectWindow(native, prefix, target, byType, Date.now() + 5000);
    expect((await filtered?.execute({}))?.hits).toEqual([]);
    const missingPlan = { ...plan, text: parseText('UnindexedWord') };
    const empty = await prepareTerminalSubjectWindow(native, prefix, target, missingPlan, Date.now() + 5000);
    expect(empty).toBeUndefined();
    const published = newId(route);
    await put(published, ['UnindexedWord']);
    const current = await prepareTerminalSubjectWindow(native, prefix, target, missingPlan, Date.now() + 5000);
    expect((await current?.execute({}))?.hits.map((hit) => hit.id)).toEqual([published]);
    // A write after the frequency estimate can widen the original mandatory posting.
    // The actual lookahead decides exhaustion even when the original estimate was smaller.
    const expands = parseText('Growing');
    await put(newId(route), ['Growing']);
    const expanding = await prepareTerminalSubjectWindow(
      native,
      prefix,
      target,
      { ...plan, text: expands, pageSize: 1 },
      Date.now() + 20_000,
    );
    expect(expanding).toBeDefined();
    await put(newId(route), ['Growing']);
    expect(await expanding!.execute({})).toBeUndefined();
    const broad = parseText('北海');
    const broadPage = await prepareTerminalSubjectWindow(
      native,
      prefix,
      target,
      { ...plan, text: broad, pageSize: 1 },
      Date.now() + 5000,
    );
    expect(await broadPage?.execute({})).toBeUndefined();
    const rejected = newId(route);
    await put(second, ['北海'], 'schema:Movie');
    await put(rejected, ['北海'], 'schema:Movie');
    const narrowed = {
      ...plan,
      text: broad,
      pageSize: 1,
      boost: '北海',
      query: compileText(broad, { field: 'search_text', prefix: 't' }).query,
      filterDocument: { type: { in: ['schema:Book'] } },
    };
    const examined = await prepareTerminalSubjectWindow(native, prefix, target, narrowed, Date.now() + 5000);
    const startNarrowed = {};
    const closed = await examined?.execute(startNarrowed);
    if (!closed || !examined) throw new Error('The finite filtered window did not close');
    expect(closed.hits.map((hit) => hit.id)).toEqual([first]);
    expect(
      readTerminalSubjectWindow(closed.receipt, startNarrowed, target, examined.incarnation, narrowed)
        ?.map((hit) => hit.id)
        .sort(),
    ).toEqual([first, second, rejected].sort());
    const oversized = parseText('Unbounded');
    for (let i = 0; i < 10; i++) await put(newId(route), ['Unbounded']);
    expect(
      await prepareTerminalSubjectWindow(
        native,
        prefix,
        target,
        { ...plan, text: oversized, pageSize: 1 },
        Date.now() + 5000,
      ),
    ).toBeUndefined();
    await put(newId(route), ['Lucent']);
    const conjunction = await prepareTerminalSubjectWindow(
      native,
      prefix,
      target,
      { ...plan, pageSize: 1 },
      Date.now() + 5000,
    );
    expect((await conjunction?.execute({}))?.hits.map((hit) => hit.id)).toEqual([first]);
    await put(newId(route), ['Onyx Lunar']);
    await put(newId(route), ['Onyx Lunar']);
    const common = parseText('Onyx Lunar');
    const nonterminal = await prepareTerminalSubjectWindow(
      native,
      prefix,
      target,
      { ...plan, text: common, pageSize: 1 },
      Date.now() + 5000,
    );
    expect(nonterminal).toBeDefined();
    expect(await nonterminal!.execute({})).toBeUndefined();
    const alternative = parseText('Lucent | 北海');
    expect(
      await prepareTerminalSubjectWindow(native, prefix, target, { ...plan, text: alternative }, Date.now() + 5000),
    ).toBeUndefined();
    const work = { bytes: 64 * 1024, deadline: Date.now() + 10_000, settle() {} };
    const opening = await readTerminalPhysicalCut(native, target, work);
    if (!opening) throw new Error('The immutable primary was not established');
    const observeCheckpoint = (invalidOrder: boolean): OpenSearch => ({
      ...native,
      async request<T>(...args: Parameters<OpenSearch['request']>) {
        const response = await native.request<T>(...args);
        const stats = response.body as {
          indices: Record<
            string,
            {
              shards: Record<
                string,
                {
                  seq_no: {
                    max_seq_no: number;
                    local_checkpoint: number;
                    global_checkpoint: number;
                  };
                }[]
              >;
            }
          >;
        };
        const point = stats.indices[target]!.shards['0']![0]!.seq_no;
        point.max_seq_no++;
        if (invalidOrder) point.global_checkpoint = point.max_seq_no + 1;
        return response;
      },
    });
    expect(await readTerminalPhysicalCut(observeCheckpoint(false), target, work, opening)).toBeUndefined();
    await expect(readTerminalPhysicalCut(observeCheckpoint(true), target, work, opening)).rejects.toThrow();
    const replaced = await prepareTerminalSubjectWindow(native, prefix, target, plan, Date.now() + 20_000);
    expect(replaced).toBeDefined();
    await native.request('DELETE', `/${target}`);
    await createSubjectIndex(native, prefix, 1);
    await put(first, ['Different incarnation']);
    await native.request('POST', `/${target}/_flush`);
    await expect(readTerminalPhysicalCut(native, target, work, opening)).rejects.toThrow();
    await expect(replaced!.execute({})).rejects.toThrow();
  } finally {
    await native.request('DELETE', `/${target}`);
  }
}, 45000);
