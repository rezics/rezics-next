import { expect, test } from 'bun:test';
import { isAgentHandoff, matchesHandoff, proposeHandoff, readHandoffReply } from '@rezics/operations/agent-handoff';
import { candidateContext } from '../src/features/catalogue/candidate-context';
import { pinComparison, projectRecord } from '../src/features/catalogue/subject-comparison/projection';
import { comparisonReading } from '../src/features/catalogue/subject-comparison/reading';
import {
  approvedIssues,
  comparisonDraft,
  issueText,
  researchContext,
  researchReading,
  type Proposal,
} from '../src/features/catalogue/subject-comparison/research';
import { comparisonLanguage } from '../src/features/catalogue/subject-comparison/sdk-words';
import { bookEditions, bookSubjectRead } from '../src/kernel/fixtures/book-showcase';
import { admitReferenceManifest, componentReferenceId, referenceBlock } from '../src/knowledge/reference-model';

const labels = {
  fact: 'Catalogue fact',
  difference: 'Discrepancy',
  relationship: 'Possible missing link',
  unresolved: 'Unresolved',
  revision: (n: number) => 'Revision ' + n,
};

async function editions() {
  const language = (await comparisonLanguage('en'))!;
  function entry(index: number) {
    const { subject, related } = bookSubjectRead(bookEditions[index]!.id);
    const current = { ...subject, revision: 47, labels: { en: 'The Atlas of Borrowed Days' } };
    const record = projectRecord(language.labels, current, related, { text: 'Edition', lang: undefined }, 'en');
    pinComparison(record, current);
    return record;
  }
  const pair = { left: entry(2), right: entry(3) };
  const table = comparisonReading(language.words, pair, 'en', 'different', candidateContext);
  const reading = researchReading(table)!;
  const selected = reading.rows.flatMap(({ fact }, index) => (fact.property === 'schema:numberOfPages' ? [index] : []));
  return { pair, table, reading, selected, context: researchContext(reading, selected)! };
}

test('a filtered comparison cites the two original assertions on the edited finding, even for identical titles', async () => {
  const { reading, context, selected, pair } = await editions();
  expect(context.evidence.map(({ value }) => value)).toEqual(['352', '368']);
  expect(JSON.stringify(context)).not.toContain('Mara Chen');
  expect(reading.rows.some(({ fact }) => fact.property === 'schema:translator')).toBe(false);
  const handoff = { version: 1 as const, ticket: 'a'.repeat(32), request: 'Which printing is longer?', context };
  expect(isAgentHandoff(handoff)).toBe(true);
  const proposal: Proposal = {
    kind: 'comparison',
    issues: [
      { category: 'unresolved', text: 'Leave this out', sources: [2] },
      { category: 'difference', text: 'Original wording', sources: [2, 1] },
    ],
  };
  const reply = proposeHandoff(handoff, proposal)!;
  expect(readHandoffReply({ ...handoff, ticket: 'c'.repeat(32) }, reply)).toBeNull();
  const issues = approvedIssues(context, [
    { ...proposal.issues[0]!, include: false },
    { ...proposal.issues[1]!, include: true, text: 'The second edition lists 16 more pages.' },
  ])!;
  const result = comparisonDraft(context, issues, 'Printings', labels)!;
  expect(result.subjectId).toBe(pair.left.id);
  expect(result.requireUnshared).toBe(true);
  const { body, references } = result.draft;
  const cited = admitReferenceManifest(body, references)!.filter(({ role }) => role === 'cites');
  expect(cited.map(({ target }) => target)).toEqual(
    [pair.right, pair.left].map((entry) => {
      const { property, statement, assertion } = entry.facts.find((fact) => fact.property === 'schema:numberOfPages')!;
      return {
        kind: 'fact',
        subjectId: entry.id,
        property,
        statementId: statement,
        revision: 1,
        release: assertion!.release,
      };
    }),
  );
  expect(cited[0]!.sourceBlockId).toBe(cited[1]!.sourceBlockId);
  expect(JSON.stringify(referenceBlock(body, cited[0]!.sourceBlockId!))).toContain('16 more pages');
  const blocks = body.doc.content!;
  const claim = blocks.findIndex((block) => block.attrs?.id === cited[0]!.sourceBlockId);
  expect(blocks.slice(claim + 1, claim + 3).map(componentReferenceId)).toEqual(cited.map(({ id }) => id));
  const report = issueText(reading, selected, issues, labels, 'https://example.invalid')!;
  expect(report).toContain(reading.rows[selected[1]!]!.href);
  expect(report).toContain('Revision 47');
  expect(report).toContain('Revision 1');
  expect(JSON.stringify([body, report])).not.toMatch(/Leave this out|Original wording|Mara Chen/);
});

test('an issue cannot cite an unchecked occurrence, forge a citation or call one reading a discrepancy', async () => {
  const { context } = await editions();
  const issue = { category: 'difference', text: 'Check the page counts.', sources: [1, 2] };
  for (const invalid of [
    { ...issue, sources: [1] },
    { ...issue, sources: [1, 2, 2] },
    { ...issue, sources: [1, 3] },
    { ...issue, sources: [] },
    { ...issue, target: context.B.subjectId },
    { ...issue, text: 'Disguised\u202ereference' },
  ])
    expect(matchesHandoff(context, { kind: 'comparison', issues: [invalid] })).toBe(false);
});

test('reselecting a statement, changing its conditions or advancing either entry retires the request', async () => {
  const { pair, table, reading, selected } = await editions();
  const assertion = reading.rows[selected[1]!]!.fact;
  const original = assertion.assertion!.revision;
  assertion.assertion!.revision++;
  expect(researchReading(table)?.stamp).not.toBe(reading.stamp);
  assertion.assertion!.revision = original;
  assertion.notes.push('Market · France');
  expect(researchReading(table)?.stamp).not.toBe(reading.stamp);
  assertion.notes.pop();
  expect(researchReading(table)?.stamp).toBe(reading.stamp);
  pair.left.source!.revision++;
  expect(researchReading(table)?.stamp).not.toBe(reading.stamp);
  expect(researchReading({ ...table, realm: pair.right.id })).toBeUndefined();
});
