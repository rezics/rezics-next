import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { matchesHandoff, type AgentHandoffContext, type AgentHandoffProposal } from '@rezics/operations/agent-handoff';
import { citedResearchDraft } from '../../../knowledge/research/draft';
import { candidateContext } from '../candidate-context';
import { citationPath, validOrigin } from '../cite/address';
import { line } from './text';
import type { Fact } from './projection';
import type { Presentation } from './reading';

export type Context = Extract<AgentHandoffContext, { kind: 'comparison' }>;
export type Proposal = Extract<AgentHandoffProposal, { kind: 'comparison' }>;
export type Issue = Proposal['issues'][number];
export type Selection = Issue & { include: boolean };
export const evidenceLimit = 12;
const sides = ['A', 'B'] as const;
type Side = (typeof sides)[number];
export type Evidence = { side: Side; fact: Fact; href: string };
type Labels = Record<Issue['category'] | 'fact', string> & { revision: (revision: number) => string };

/** Use the same filtered occurrence order as Export, including separate conditions for a repeated target. */
export function researchReading(reading: Presentation) {
  const { records, context, realm, locale, view, needs, sections, title, explanation } = reading;
  if (context !== candidateContext || realm !== undefined || records[0].id === records[1].id) return;
  const [left, right] = records;
  if (!left.source || !right.source) return;
  const A = { subjectId: left.id, title: line(title(left)), ...left.source };
  const B = { subjectId: right.id, title: line(title(right)), ...right.source };
  const rows: Evidence[] = [];
  for (const { rows: group } of sections) {
    for (const row of group) {
      for (const fact of row.left) rows.push({ side: 'A', fact, href: explanation(left, fact).href });
      for (const fact of row.right) rows.push({ side: 'B', fact, href: explanation(right, fact).href });
    }
  }
  // Keep the full native values, qualifiers and positions in the local comparison only.
  const stamp = bytesToHex(
    sha256(utf8ToBytes(JSON.stringify([locale, view, needs, A, B, rows.map(({ side, fact }) => [side, fact])]))),
  );
  return { A, B, rows, stamp, locale };
}

export type Reading = NonNullable<ReturnType<typeof researchReading>>;

/** The ticket numbers refer to this explicit subset, never to page offsets or source URLs. */
export function researchContext(reading: Reading, selected: readonly number[]): Context | undefined {
  if (!selected.length || selected.length > evidenceLimit || new Set(selected).size !== selected.length) return;
  const evidence: Context['evidence'] = [];
  for (const index of selected) {
    const row = reading.rows[index];
    if (!row) return;
    const { side, fact } = row;
    const { value, notes, label, assertion, property, statement } = fact;
    if (!assertion) return;
    evidence.push({
      side,
      property,
      statementId: statement,
      revision: assertion.revision,
      release: assertion.release,
      field: line(label.text),
      value: line(value.text),
      ...(value.target && { targetId: value.target }),
      ...(value.language && { language: line(value.language) }),
      qualifiers: notes.map(line),
    });
  }
  return { kind: 'comparison', A: reading.A, B: reading.B, evidence };
}

export function approvedIssues(context: Context, edits: Selection[]): Proposal | undefined {
  const issues = edits.flatMap(({ include, category, sources, text }) =>
    include ? [{ category, sources, text: text.trim() }] : [],
  );
  const proposal = { kind: 'comparison' as const, issues };
  return issues.length && matchesHandoff(context, proposal) ? proposal : undefined;
}

/** The author can change wording and inclusion. The host alone resolves statements and creates references. */
export function comparisonDraft(context: Context, proposal: Proposal, title: string, labels: Labels) {
  if (!proposal.issues.length || !matchesHandoff(context, proposal)) return null;
  const entries = sides.map((side) => {
    const { subjectId, title, revision } = context[side];
    return {
      text: [side, title, labels.revision(revision)].join(' · '),
      citations: [{ target: { kind: 'subject' as const, subjectId }, label: side + ' · ' + subjectId }],
    };
  });
  const paragraphs = proposal.issues.map(({ category, text, sources }) => ({
    text: labels[category] + ' — ' + text,
    citations: sources.map((source) => {
      const { side, field, property, statementId, revision, release } = context.evidence[source - 1]!;
      return {
        target: { kind: 'fact' as const, subjectId: context[side].subjectId, property, statementId, revision, release },
        label: [side, field.length <= 128 ? field : labels.fact, labels.revision(revision)].join(' · '),
      };
    }),
  }));
  return citedResearchDraft(context.A.subjectId, title, [...entries, ...paragraphs], 'below');
}

/** An editable issue list for readers without a private notebook. Only kept citations leave the review. */
export function issueText(reading: Reading, selected: number[], proposal: Proposal, labels: Labels, origin: string) {
  const context = researchContext(reading, selected);
  if (!validOrigin(origin) || !context || !matchesHandoff(context, proposal) || !proposal.issues.length) return;
  const lines = sides.map((side) => {
    const { title, subjectId, revision, release } = context[side];
    return [
      side,
      title,
      subjectId,
      labels.revision(revision),
      release,
      new URL(citationPath(subjectId, reading.locale), origin).href,
    ].join(' · ');
  });
  for (const { category, text, sources } of proposal.issues) {
    lines.push('', labels[category] + ' — ' + text);
    for (const source of sources) {
      const { side, field, value, language, targetId, qualifiers, property, statementId, revision, release } =
        context.evidence[source - 1]!;
      const row = reading.rows[selected[source - 1]!]!;
      lines.push(
        [side, field, value, language, targetId, ...qualifiers].filter(Boolean).join(' · '),
        [context[side].subjectId, property, statementId, labels.revision(revision), release].join(' · '),
        new URL(row.href, origin).href,
      );
    }
  }
  return lines.join('\n');
}
