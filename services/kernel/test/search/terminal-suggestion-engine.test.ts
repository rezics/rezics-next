import { expect, test } from 'bun:test';
import { newId, partitionOf } from '../../src/route/route.ts';
import { createSubjectIndex, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import {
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
