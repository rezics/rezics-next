import { expect, test } from 'bun:test';
import { newId, partitionOf } from '../../src/route/route.ts';
import { createSubjectIndex, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import {
  prepareScopedSuggestionWindow,
  prepareTerminalSuggestionWindow,
  readTerminalSuggestionWindow,
} from '../../src/search/terminal-suggestion-window.ts';

test('a prefix receipt belongs to one source start, exact input and unchanged native reader', async () => {
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `prefix-window-${crypto.randomUUID().slice(0, 12)}-`;
  const target = subjectIndexName(prefix, 1);
  const route = 321;
  const plan = {
    purpose: 'suggest' as const,
    prefix: 'Kepl',
    size: 4,
    generation: 1,
    filterDocument: undefined,
    text: undefined,
  };
  const put = async (label: string) => {
    const id = newId(route);
    await search.request(
      'PUT',
      `/${target}/_doc/${id}`,
      {
        id,
        partition: partitionOf(route),
        security_revision: 1,
        names: [label],
        name_sort: label,
        type: 'schema:Book',
      },
      { query: { refresh: true } },
    );
    return id;
  };
  const open = () => prepareTerminalSuggestionWindow(search, prefix, target, plan, Date.now() + 10000);
  try {
    await createSubjectIndex(search, prefix, 1);
    const first = await put('Kepler');
    await search.request('POST', `/${target}/_flush`);
    const changing = await open();
    expect(changing).toBeDefined();
    const second = await put('Kepler archive');
    expect(await changing!.execute({})).toBeUndefined();

    const current = await open();
    expect(current).toBeDefined();
    const start = {};
    const result = await current!.execute(start);
    expect(result?.hits.map((hit) => hit.id).sort()).toEqual([first, second].sort());
    expect(readTerminalSuggestionWindow(result!.receipt, start, target, current!.incarnation, plan)).toEqual(
      result!.hits,
    );
    expect(readTerminalSuggestionWindow(result!.receipt, {}, target, current!.incarnation, plan)).toBeUndefined();
    expect(
      readTerminalSuggestionWindow(result!.receipt, start, target, current!.incarnation, { ...plan, size: 1 }),
    ).toBeUndefined();
    await expect(current!.execute(start)).rejects.toThrow();
  } finally {
    await search.request('DELETE', `/${target}`).catch(() => undefined);
  }
});

test('scoped prefix refills keep score and id order on one unchanged primary and bind the complete receipt', async () => {
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `scoped-prefix-${crypto.randomUUID().slice(0, 12)}-`;
  const target = subjectIndexName(prefix, 1);
  const plan = {
    purpose: 'suggest' as const,
    prefix: 'Kep',
    size: 3,
    generation: 1,
    filterDocument: undefined,
    text: undefined,
  };
  const ids = Array.from({ length: 7 }, () => newId(321)).sort();
  const put = (id: string) =>
    search.request(
      'PUT',
      `/${target}/_doc/${id}`,
      {
        id,
        partition: partitionOf(321),
        security_revision: 1,
        names: ['Kepler'],
        name_sort: 'Kepler',
        type: 'schema:Book',
      },
      { query: { refresh: true } },
    );
  try {
    await createSubjectIndex(search, prefix, 1);
    for (const id of ids) await put(id);
    await search.request('POST', `/${target}/_flush`);
    const rounds: string[][] = [];
    const window = await prepareScopedSuggestionWindow(
      search,
      prefix,
      target,
      plan,
      Date.now() + 10000,
      async (rows) => {
        rounds.push(rows.map((r) => r.id));
        return rounds.length === 1 ? 1 : 0;
      },
    );
    const start = {};
    const read = await window!.execute(start);
    expect(rounds).toEqual([ids.slice(0, 3), ids.slice(3, 6)]);
    expect(readTerminalSuggestionWindow(read.receipt, start, target, window!.incarnation, plan)).toBeUndefined();
    expect(
      readTerminalSuggestionWindow(read.receipt, start, target, window!.incarnation, plan, true)?.map((row) => row.id),
    ).toEqual(ids.slice(0, 6));
    expect(readTerminalSuggestionWindow(read.receipt, {}, target, window!.incarnation, plan, true)).toBeUndefined();
    await expect(window!.execute(start)).rejects.toThrow();

    const changed = await prepareScopedSuggestionWindow(search, prefix, target, plan, Date.now() + 10000, async () => {
      await put(newId(321));
      return 0;
    });
    await expect(changed!.execute({})).rejects.toThrow();
  } finally {
    await search.request('DELETE', `/${target}`);
  }
});
