import {
  allows,
  InvalidStoryBlock,
  sampleTrials,
  type Condition,
  type TrialAddress,
  type TrialProgram,
  type TrialReport,
  type TrialRoute,
} from '@rezics/narrata';
import { passages, reachable, type Graph } from './narrata-audit-graph';
import { DraftIssue } from './narrata-draft';
import type { TrialBook } from './narrata-trial-session';

type Finding = {
  address: TrialAddress;
  kind: 'missing' | 'invalid' | 'disconnected' | 'blank' | 'blocked' | 'noExit' | 'unseen' | 'untested' | 'limit';
  reason?: 'missing';
  route?: TrialRoute;
  condition?: { rule: Condition; actual: number };
};
const groups = () => ({
  broken: [] as Finding[],
  stops: [] as Finding[],
  islands: [] as Finding[],
  endings: [] as Finding[],
  uncertain: [] as Finding[],
});
export type Findings = ReturnType<typeof groups>;
export type AuditResult = {
  groups: Findings;
  incomplete: boolean;
  truncated: boolean;
  tried: number;
  options: number;
  finished: number;
  sampled: number;
};

const key = (address: TrialAddress) => address.occurrenceId + '/' + (address.choicePointId ?? '');

// Reuse an actual prefix to the decision, never a guessed path through a condition.
// A hidden or disabled answer needs the exact failed row in the state we replay.
function observations(report: TrialReport, programs: Map<string, TrialProgram>, findings: Findings) {
  const paths = new Map<string, TrialRoute>();
  const selected = new Map<string, TrialRoute>();
  const unseen = new Map(
    report.coverage.filter((item) => !item.available).map((item) => [item.occurrenceId + '/' + item.optionId, item]),
  );
  const warned = new Set(report.warnings);
  const stopped = new Set<string>();
  for (const { route, visits, problem } of report.samples) {
    for (const [i, visit] of visits.entries()) {
      const { occurrenceId, point } = visit.position;
      const choice = !visit.ended && programs.get(occurrenceId)?.choices[point];
      if (!choice) continue;
      const { choicePointId } = choice;
      const address = { occurrenceId, choicePointId };
      const prefix: TrialRoute = {
        entry: route.entry,
        steps: route.steps.slice(0, i),
        stop: { kind: 'decision', choicePointId },
      };
      if (!paths.has(key(address))) paths.set(key(address), prefix);
      // Prefer the state that actually took this option. Another arrival at the
      // same decision might hide it or leave it disabled.
      for (const id of route.steps[i]?.optionIds ?? []) {
        const option = occurrenceId + '/' + id;
        if (!selected.has(option)) selected.set(option, prefix);
      }
      if (
        problem &&
        i === problem.step &&
        (problem.reason === 'blocked' ||
          (problem.reason === 'loop' && warned.has(problem)) ||
          problem.reason === 'limit')
      ) {
        const kind = problem.reason === 'loop' ? 'noExit' : problem.reason;
        const id = key(address) + kind;
        if (!stopped.has(id)) {
          stopped.add(id);
          findings.stops.push({ kind, address, route: prefix });
        }
      }
      const state = new Map(visit.counters.map((item) => [item.key, item.value]));
      for (const option of choice.options) {
        const id = occurrenceId + '/' + option.id;
        if (!unseen.has(id)) continue;
        for (const ruleGroup of ['visibleIf', 'enabledIf'] as const) {
          const rules = option[ruleGroup];
          const ruleRow = rules?.findIndex((rule) => !allows([rule], state)) ?? -1;
          const rule = rules?.[ruleRow];
          if (!rule) continue;
          findings.uncertain.push({
            kind: 'unseen',
            address: { ...address, optionId: option.id, ruleGroup, ruleRow },
            route: prefix,
            condition: { rule, actual: state.get(rule.key) ?? 0 },
          });
          unseen.delete(id);
          break;
        }
      }
    }
  }
  return { paths, selected };
}

function summarize(audit: DraftAudit, report: TrialReport, programs: Map<string, TrialProgram>): AuditResult {
  const { graph, first, book, issues } = audit;
  const findings = groups();
  for (const issue of issues) findings.broken.push(issue);
  const { paths, selected } = observations(report, programs, findings);
  const incomplete = !!book.skipped || issues.length > 0 || !graph.has(first);
  const reached = reachable(graph, first);
  for (const chapter of graph.values()) {
    for (const point of chapter) {
      const { address, options, next } = point;
      const route = paths.get(key(address));

      for (const { id, outcome } of options) {
        const source = { ...address, optionId: id };
        const witness = selected.get(address.occurrenceId + '/' + id) ?? route;
        const replay = witness ? { route: witness } : {};
        if ('occurrenceId' in outcome && !book.directory.has(outcome.occurrenceId))
          findings.broken.push({ kind: 'missing', reason: 'missing', address: source, ...replay });
        if (reached.has(point) && next?.blank && outcome.kind === 'continue')
          findings.endings.push({ kind: 'blank', address: source, ...replay });
      }
      if (!reached.has(point)) {
        if (!incomplete && (!point.blank || point === chapter[0]))
          findings.islands.push({ kind: 'disconnected', address });
      } else if (point.blank && point === chapter[0]) findings.endings.push({ kind: 'blank', address });
      else if (next && !route) findings.uncertain.push({ kind: 'untested', address });
    }
  }
  return {
    groups: findings,
    incomplete,
    truncated: report.truncated,
    tried: report.coverage.filter((item) => item.selected).length,
    options: report.coverage.length,
    sampled: report.samples.length,
    finished: report.samples.filter((item) => item.status === 'finished').length,
  };
}

/** One private, pinned scan. Advance only after a successful read or a definite diagnostic. */
export class DraftAudit {
  readonly graph: Graph = new Map();
  readonly issues: Finding[] = [];
  private readonly queue: string[];
  checked = 0;
  result?: AuditResult;

  constructor(
    readonly book: TrialBook,
    readonly first: string,
  ) {
    this.queue = [...book.directory.keys()];
  }

  async advance(signal: AbortSignal, progress: () => void, all = false) {
    const { book } = this;
    await book.verify(book.local.occurrenceId, signal);
    let remaining = 20;
    while (this.checked < this.queue.length || book.more) {
      if (!all && remaining <= 0) return;
      if (this.checked === this.queue.length) {
        const page = await book.next(signal);
        for (const row of page) this.queue.push(row.occurrenceId);
        if (!page.length) remaining--;
        progress();
        continue;
      }
      const occurrenceId = this.queue[this.checked]!;
      try {
        const { chapter } = await book.frame(occurrenceId, signal);
        this.graph.set(occurrenceId, passages(occurrenceId, chapter));
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof InvalidStoryBlock)
          this.issues.push({ kind: 'invalid', address: { occurrenceId, ...error.location } });
        else if (error instanceof DraftIssue && (error.kind === 'missing' || error.kind === 'invalid'))
          this.issues.push({ kind: error.kind, address: { occurrenceId } });
        else throw error;
      }
      remaining--;
      this.checked++;
      progress();
    }
    const { read, seen } = book.programs(signal);
    const report = await sampleTrials(
      async (id) => {
        if (!this.graph.has(id)) return null;
        const program = await read(id);
        if (!program) throw new DraftIssue('unavailable');
        return program;
      },
      this.first,
      [],
    );
    signal.throwIfAborted();
    this.result = summarize(this, report, seen);
    progress();
  }
}
