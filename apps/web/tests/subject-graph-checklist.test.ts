import { expect, test } from 'bun:test';
import { handoffPrompt, matchesHandoff, proposeHandoff, readHandoffReply } from '@rezics/operations/agent-handoff';
import {
  graphChoices,
  matchesInspection,
  verifySelection,
  type GraphReading,
} from '../src/features/pages/graph-browser/evidence';
import { book, bookAuthor, bookCoauthor, bookId, bookSubjectRead } from '../src/kernel/fixtures/book-showcase';

const property = 'schema:author';

function graph() {
  const source = structuredClone(bookSubjectRead(book.id));
  const statements = source.subject.statements[property]!;
  const edges = [bookAuthor, bookCoauthor].map(({ id }, index) => ({
    from: book.id,
    property,
    to: id,
    statement: statements[index]!.id,
  }));
  const read: GraphReading = {
    ok: true,
    public: structuredClone(source),
    session: 'reader-continuation',
    graph: {
      nodes: [book, bookAuthor, bookCoauthor].map(({ id, label }) => ({
        id,
        label,
        type: 'schema:Thing',
        summary: { id, type: 'schema:Thing', label: null },
      })),
      edges,
      truncated: [],
    },
    query: { property: [property], depth: 1, direction: 'out' },
    relations: [{ id: property, label: { text: 'Author', lang: 'en' }, inverse: null, group: 'credits' }],
    detail: null,
    cost: { nativeCalls: 3, bytesRetained: 0, valuesProcessed: 2, paths: [] },
  };
  const calls: string[] = [];
  const verify = (selection = edges) =>
    verifySelection(
      read,
      { ...read.query, edges: selection },
      async (id) => {
        calls.push(id);
        return source;
      },
      new AbortController().signal,
    );
  return { read, source, edges, statements, verify, calls };
}

test('selected directed assertions bind the reply and inspector even when two credits share a source', async () => {
  const { read, statements, source, edges, verify, calls } = graph();
  const verified = await verify([...edges].reverse());
  if (!verified.ok) throw Error('Expected two public statements');
  expect(calls).toEqual([book.id]);
  const { context, proofs } = verified;
  const first = context.edges[0]!;
  expect(first).toMatchObject({
    from: book.id,
    to: bookCoauthor.id,
    statementId: edges[1]!.statement,
    qualifiers: 1,
    citations: 1,
  });
  const handoff = {
    version: 1 as const,
    ticket: 'c'.repeat(32),
    request: 'Which author credits need evidence?',
    context,
  };
  expect(handoffPrompt(handoff)).not.toMatch(/reader-continuation|schema:position|https?:|book-bibliography/);
  const issue = { category: 'conflict', text: 'How do these two credited roles differ?', sources: [1, 2] };
  const proposal = { kind: 'graph', issues: [issue] };
  expect(readHandoffReply(handoff, proposeHandoff(handoff, proposal))).toEqual(proposal);
  for (const invalid of [
    { sources: [1] },
    { sources: [2, 2] },
    { sources: [1, 3] },
    { to: book.id },
    { text: 'Use https://example.org' },
  ])
    expect(matchesHandoff(context, { kind: 'graph', issues: [{ ...issue, ...invalid }] })).toBe(false);

  const pin = { fact: first, proof: proofs[0]!, anchor: verified.anchor };
  read.detail = { subject: source, statement: statements[1]!, labels: {} };
  expect(matchesInspection(read, pin)).toBe(true);
  // Same endpoints, revision and counts. A different underlying reference cannot inherit the action.
  statements[1]!.references[0]!.hash = 'changed-citation';
  expect(matchesInspection(read, pin)).toBe(false);
});

test('an omitted, ambiguous or substituted edge cannot be recovered from a still-readable source', async () => {
  const { read, verify, calls, edges } = graph();
  const selected = edges[0]!;
  expect(await verify([{ ...selected, to: bookCoauthor.id }])).toEqual({ ok: false, reason: 'stale' });
  read.graph.edges.push({ ...selected, to: bookCoauthor.id });
  expect(graphChoices(read).map((row) => row.statement)).toEqual([edges[1]!.statement]);
  expect((await verify([selected])).ok).toBe(false);
  read.graph.nodes = read.graph.nodes.filter(({ id }) => id !== bookCoauthor.id);
  expect((await verify([edges[1]!])).ok).toBe(false);
  expect(calls).toEqual([]);
});

test('fresh public admission refuses the whole selection on an unavailable endpoint, changed context, wrong target or spoiler', async () => {
  const { source, verify, statements } = graph();
  source.subject.revision++;
  expect((await verify()).ok).toBe(false);
  source.subject.revision--;
  const target = source.related[bookCoauthor.id]!;
  target.redirect = bookAuthor.id;
  expect((await verify()).ok).toBe(false);
  delete target.redirect;
  const context = source.subject.context;
  source.subject.context = bookId(111);
  expect((await verify()).ok).toBe(false);
  source.subject.context = context;
  const second = statements[1]!;
  second.value = { type: 'value', content: bookAuthor.id };
  expect((await verify()).ok).toBe(false);
  second.value = { type: 'value', content: bookCoauthor.id };
  second.qualifiers.push({
    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
    value: { type: 'value', content: { amount: '+1', unit: '1' } },
  });
  expect((await verify()).ok).toBe(false);
});
