import { advertisedVersion, preferRelease, versionMatcher, type VersionMatch } from './versions.ts';

export type ReleaseRef = { packageId: string; releaseId: string };
export type Requirement = {
  packageId: string;
  releaseId?: string | undefined;
  constraint?: string | undefined;
  external?: boolean | undefined;
};
export type ExternalRequirement = Omit<Requirement, 'constraint' | 'external'> & { version?: string | undefined };
export type PackageCandidate = ReleaseRef & {
  version?: string | undefined;
  requires?: readonly Requirement[] | undefined;
  recommends?: readonly Requirement[] | undefined;
  suggests?: readonly Requirement[] | undefined;
  conflictsWith?: readonly Requirement[] | undefined;
  provides?: readonly Requirement[] | undefined;
  replacesPackage?: readonly Requirement[] | undefined;
};
export type SolveRequest = {
  roots: readonly Requirement[];
  candidates: readonly PackageCandidate[];
  pins?: readonly ReleaseRef[] | undefined;
  external?: readonly ExternalRequirement[] | undefined;
  /** A missing match in one of these candidate pools cannot establish that no matching release exists. */
  incomplete?: readonly string[] | undefined;
  optional?: 'none' | 'recommended' | 'all' | undefined;
  allowReplacements?: boolean | undefined;
};
type Kind = 'root' | 'requires' | 'recommends' | 'suggests';
type Origin = { from: ReleaseRef | null; requirement: Requirement; kind: Kind };
export type SolveEdge = Origin & { to: ReleaseRef | null; via: 'direct' | 'provides' | 'replacesPackage' | 'external' };
type Problem =
  | 'missing'
  | 'unread'
  | 'missing-external'
  | 'unknown-version'
  | 'unsupported-constraint'
  | 'release'
  | 'version'
  | 'pinned'
  | 'conflict'
  | 'replaced'
  | 'optional-disabled'
  | 'limit'
  | 'invalid';
export type SolveIssue = Origin & { chain: ReleaseRef[]; code: Problem; related?: ReleaseRef | undefined };
export type PackageLock = { version: 1; releases: ReleaseRef[] };
type Report = {
  selected: PackageCandidate[];
  edges: SolveEdge[];
  /** Each group is a strongly connected component, including single-release self references. */
  cycles: ReleaseRef[][];
  issues: SolveIssue[];
  skipped: SolveIssue[];
};
export type SolveResult = Report &
  (
    | { status: 'resolved'; lock: PackageLock }
    | { status: 'blocked' | 'incomplete' | 'limit' | 'invalid'; lock?: never }
  );

export const solverLimits = Object.freeze({
  roots: 64,
  candidates: 512,
  selected: 128,
  relations: 8192,
  perRelation: 128,
  external: 256,
  pins: 128,
  incomplete: 512,
  id: 256,
  expression: 1500,
  steps: 250_000,
} as const);

const reference = ({ packageId, releaseId }: ReleaseRef): ReleaseRef => ({ packageId, releaseId });
type Need = Origin & { chain: ReleaseRef[] };
const relations = ['requires', 'recommends', 'suggests', 'conflictsWith', 'provides', 'replacesPackage'] as const;

class Stop {
  constructor(
    readonly code: 'invalid' | 'limit',
    readonly need?: Need,
  ) {}
}

function list<T>(values: readonly T[] | undefined, max: number): readonly T[] {
  if (values === undefined) return [];
  if (!Array.isArray(values)) throw new Stop('invalid');
  if (values.length > max) throw new Stop('limit');
  return values;
}

function text(value: string, max: number) {
  if (typeof value !== 'string' || !value) throw new Stop('invalid');
  if (value.length > max) throw new Stop('limit');
  if (value.trim() !== value || /[\x00-\x1f\x7f-\x9f]/u.test(value)) throw new Stop('invalid');
}

function checkRequirement(row: Requirement, exact = false) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Stop('invalid');
  text(row.packageId, solverLimits.id);
  if (exact || row.releaseId !== undefined) text(row.releaseId!, solverLimits.id);
  if (row.constraint !== undefined) text(row.constraint, solverLimits.expression);
  if (row.external !== undefined && typeof row.external !== 'boolean') throw new Stop('invalid');
}

function validate(request: SolveRequest) {
  if (!request || !Array.isArray(request.candidates) || !list(request.roots, solverLimits.roots).length)
    throw new Stop('invalid');
  if (request.optional !== undefined && !['none', 'recommended', 'all'].includes(request.optional))
    throw new Stop('invalid');
  if (request.allowReplacements !== undefined && typeof request.allowReplacements !== 'boolean')
    throw new Stop('invalid');
  for (const row of request.roots) checkRequirement(row);
  for (const id of list(request.incomplete, solverLimits.incomplete)) text(id, solverLimits.id);
  const pins = new Map<string, string>();
  for (const row of list(request.pins, solverLimits.pins)) {
    checkRequirement(row, true);
    if (pins.has(row.packageId) && pins.get(row.packageId) !== row.releaseId) throw new Stop('invalid');
    pins.set(row.packageId, row.releaseId);
  }
  const environment = new Map<string, ExternalRequirement[]>();
  for (const row of list(request.external, solverLimits.external)) {
    checkRequirement(row);
    if (row.version !== undefined) text(row.version, solverLimits.expression);
    add(environment, row.packageId, row);
  }
  const seen = new Set<string>();
  let size = 0;
  for (const row of list<PackageCandidate>(request.candidates, solverLimits.candidates)) {
    checkRequirement(row, true);
    if (row.version !== undefined) text(row.version, solverLimits.expression);
    const key = row.packageId + '\0' + row.releaseId;
    if (seen.has(key)) throw new Stop('invalid');
    seen.add(key);
    for (const name of relations) {
      const entries = list(row[name], solverLimits.perRelation);
      size += entries.length;
      if (size > solverLimits.relations) throw new Stop('limit');
      for (const edge of entries) {
        checkRequirement(edge);
        if (edge.external && (name === 'provides' || name === 'replacesPackage')) throw new Stop('invalid');
      }
    }
  }
  return { pins, environment };
}

function add<T>(map: Map<string, T[]>, key: string, value: T) {
  const rows = map.get(key);
  if (rows) rows.push(value);
  else map.set(key, [value]);
}

type Offer = ExternalRequirement & {
  candidate: PackageCandidate;
  via: 'direct' | 'provides' | 'replacesPackage';
};

function indexCandidates(request: SolveRequest) {
  const pools = new Map<string, Offer[]>();
  const claims = new Map<PackageCandidate, Map<string, Offer[]>>();
  const candidates = [...request.candidates].sort(preferRelease);
  for (const candidate of candidates) {
    const offer: Offer = { ...reference(candidate), version: candidate.version, via: 'direct', candidate };
    add(pools, candidate.packageId, offer);
    claims.set(candidate, new Map([[candidate.packageId, [offer]]]));
  }
  for (const via of ['provides', 'replacesPackage'] as const) {
    if (via === 'replacesPackage' && !request.allowReplacements) continue;
    for (const candidate of candidates) {
      for (const alias of candidate[via] ?? []) {
        const { packageId, releaseId, constraint } = alias;
        const offer: Offer = { packageId, releaseId, version: advertisedVersion(constraint), via, candidate };
        add(pools, packageId, offer);
        if (via === 'provides') add(claims.get(candidate)!, packageId, offer);
      }
    }
  }
  return { pools, claims };
}

type Selection = { candidate: PackageCandidate; path: ReleaseRef[] };
type Pending = { need: Need; next?: Pending | undefined };
type Decision = {
  task: Pending;
  options: Offer[];
  index: number;
  edgeCount: number;
  bound?: boolean;
  added?: string | undefined;
};

function unknown(issue: SolveIssue) {
  return (
    issue.code === 'unread' ||
    issue.code === 'missing-external' ||
    issue.code === 'unknown-version' ||
    issue.code === 'unsupported-constraint'
  );
}

function problem(need: Need, code: Problem, related?: ReleaseRef): SolveIssue {
  return { ...need, code, ...(related && { related: reference(related) }) };
}

// Each decision owns one target binding, possibly one new release and the subsequent edge suffix.
// A persistent pending list allows undoing a whole branch without copying or recursively walking the graph.
class Resolver {
  private readonly evidence: ReturnType<typeof validate>;
  private readonly index: ReturnType<typeof indexCandidates>;
  private readonly incomplete: Set<string>;
  private readonly matches = versionMatcher();
  private readonly bindings = new Map<string, Offer>();
  private readonly active = new Map<string, Selection>();
  private readonly edges: SolveEdge[] = [];
  private remaining: number = solverLimits.steps;

  constructor(private readonly request: SolveRequest) {
    this.evidence = validate(request);
    this.index = indexCandidates(request);
    this.incomplete = new Set(request.incomplete);
  }

  private spend(need: Need, units = 1) {
    this.remaining -= units;
    if (this.remaining < 0) throw new Stop('limit', need);
  }

  private accepts(wanted: Requirement, actual: ExternalRequirement): VersionMatch {
    if (wanted.releaseId && wanted.releaseId !== actual.releaseId) return 'mismatch';
    return this.matches(actual.version, wanted.constraint);
  }

  private external(need: Need, conflict: boolean): SolveIssue | undefined {
    const { requirement } = need;
    const records = this.evidence.environment.get(requirement.packageId) ?? [];
    let uncertain: SolveIssue | undefined;
    for (const record of records) {
      this.spend(need);
      if (requirement.releaseId && !record.releaseId) {
        uncertain = problem(need, 'missing-external');
        continue;
      }
      const match = this.accepts(requirement, record);
      if (match === 'match') return conflict ? problem(need, 'conflict') : undefined;
      if (match !== 'mismatch') uncertain = problem(need, match);
    }
    if (uncertain) return uncertain;
    if (conflict && this.request.external !== undefined) return;
    return problem(need, records.length ? 'version' : 'missing-external');
  }

  private conflict(source: PackageCandidate, target: PackageCandidate, need: Need) {
    const claims = this.index.claims.get(target)!;
    for (const relation of ['conflictsWith', 'replacesPackage'] as const) {
      if (relation === 'replacesPackage' && !this.request.allowReplacements) continue;
      for (const requirement of source[relation] ?? []) {
        this.spend(need);
        if (requirement.external) continue;
        for (const offer of claims.get(requirement.packageId) ?? []) {
          this.spend(need);
          if (offer.via !== 'direct' && (source === target || relation === 'replacesPackage')) continue;
          const result = this.accepts(requirement, offer);
          if (result === 'mismatch') continue;
          const code = result === 'match' ? (relation === 'conflictsWith' ? 'conflict' : 'replaced') : result;
          return problem({ ...need, from: reference(source), requirement }, code, target);
        }
      }
    }
  }

  private admit(need: Need, offer: Offer): SolveIssue | undefined {
    const { candidate, via } = offer;
    const { requirement } = need;
    const { packageId, releaseId } = candidate;
    const pin = this.evidence.pins.get(packageId);
    if ((pin && pin !== releaseId) || (via !== 'direct' && this.evidence.pins.has(requirement.packageId)))
      return problem(need, 'pinned', candidate);
    if (requirement.releaseId && (via !== 'direct' || releaseId !== requirement.releaseId))
      return problem(need, 'release', candidate);
    const match = this.matches(offer.version, requirement.constraint);
    if (match !== 'match') return problem(need, match === 'mismatch' ? 'version' : match, candidate);
    const current = this.active.get(packageId);
    const bound = this.bindings.get(packageId);
    if (
      (current && current.candidate !== candidate) ||
      (bound && bound.candidate !== candidate) ||
      (via !== 'direct' && this.active.has(requirement.packageId))
    )
      return problem(need, 'conflict', candidate);
    if (current) return;
    if (this.active.size >= solverLimits.selected) return problem(need, 'limit');
    for (const edge of candidate.conflictsWith ?? []) {
      if (!edge.external) continue;
      const issue = this.external({ ...need, from: reference(candidate), requirement: edge }, true);
      if (issue) return issue;
    }
    const self = this.conflict(candidate, candidate, need);
    if (self) return self;
    for (const { candidate: other } of this.active.values()) {
      this.spend(need);
      const issue = this.conflict(candidate, other, need) ?? this.conflict(other, candidate, need);
      if (issue) return issue;
    }
  }

  private edge({ from, kind, requirement }: Need, offer?: Offer) {
    this.edges.push({
      from,
      kind,
      requirement,
      to: offer ? reference(offer.candidate) : null,
      via: offer?.via ?? 'external',
    });
  }

  /** Backtracking stays within this invocation. Earlier mandatory and accepted optional choices stay fixed. */
  private search(initial: Need[]): SolveIssue[] | undefined {
    let pending: Pending | undefined;
    for (const need of initial.toReversed()) pending = { need, next: pending };
    const start = this.edges.length;
    const decisions: Decision[] = [];
    const problems = new Map<string, SolveIssue>();
    let uncertain: SolveIssue | undefined;
    let limit: SolveIssue | undefined;
    function record(issue: SolveIssue) {
      if (unknown(issue)) uncertain ??= issue;
      if (issue.code === 'limit') limit ??= issue;
      if (problems.size >= 32) return;
      const key = JSON.stringify([issue.code, issue.from, issue.requirement, issue.related]);
      if (!problems.has(key)) problems.set(key, issue);
    }
    const undo = (choice: Decision) => {
      if (!choice.bound) return;
      this.edges.length = choice.edgeCount;
      this.bindings.delete(choice.task.need.requirement.packageId);
      if (choice.added) this.active.delete(choice.added);
      choice.added = undefined;
      choice.bound = false;
    };

    try {
      while (pending) {
        const task: Pending = pending;
        const { need } = task;
        const { requirement } = need;
        const id = requirement.packageId;
        this.spend(need);
        pending = task.next;
        const existing = this.bindings.get(id);
        if (requirement.external) {
          const issue = this.external(need, false);
          if (!issue) {
            this.edge(need);
            continue;
          }
          record(issue);
        } else if (existing) {
          const issue = this.admit(need, existing);
          if (!issue) {
            this.edge(need, existing);
            continue;
          }
          record(issue);
        } else {
          const options = this.index.pools.get(id) ?? [];
          if (!options.length) record(problem(need, this.incomplete.has(id) ? 'unread' : 'missing'));
          else decisions.push({ task, options, index: 0, edgeCount: this.edges.length });
        }

        while (true) {
          const choice = decisions.at(-1);
          if (!choice) {
            this.edges.length = start;
            return [...new Set([...(limit ? [limit] : []), ...(uncertain ? [uncertain] : []), ...problems.values()])];
          }
          undo(choice);
          const next = choice.task.need;
          const key = next.requirement.packageId;
          const offer = choice.options[choice.index++];
          if (!offer) {
            if (this.incomplete.has(key)) record(problem(next, 'unread'));
            decisions.pop();
            continue;
          }
          this.spend(next);
          const issue = this.admit(next, offer);
          if (issue) {
            record(issue);
            continue;
          }
          this.bindings.set(key, offer);
          choice.bound = true;
          this.edge(next, offer);
          pending = choice.task.next;
          const { candidate } = offer;
          if (!this.active.has(candidate.packageId)) {
            choice.added = candidate.packageId;
            const from = reference(candidate);
            const path = [...next.chain, from];
            this.active.set(candidate.packageId, { candidate, path });
            this.spend(next, candidate.requires?.length ?? 0);
            for (const requirement of candidate.requires?.toReversed() ?? []) {
              pending = { need: { kind: 'requires', from, chain: path, requirement }, next: pending };
            }
          }
          break;
        }
      }
    } catch (error) {
      for (const choice of decisions.reverse()) undo(choice);
      this.edges.length = start;
      throw error;
    }
  }

  private optional() {
    const skipped: SolveIssue[] = [];
    const seen = new Set<PackageCandidate>();
    const queue: Need[] = [];
    const suggestions: Need[] = [];
    let next = 0;
    let suggestion = 0;
    while (true) {
      for (const { candidate, path } of this.active.values()) {
        if (seen.has(candidate)) continue;
        seen.add(candidate);
        for (const kind of ['recommends', 'suggests'] as const) {
          for (const requirement of candidate[kind] ?? []) {
            const need = { from: reference(candidate), requirement, kind, chain: path };
            if (this.request.optional === 'all' || (kind === 'recommends' && this.request.optional === 'recommended'))
              (kind === 'recommends' ? queue : suggestions).push(need);
            else skipped.push(problem(need, 'optional-disabled'));
          }
        }
      }
      const need = next < queue.length ? queue[next++] : suggestions[suggestion++];
      if (!need) return skipped;
      try {
        const issues = this.search([need]);
        if (issues) skipped.push(problem(need, issues[0]!.code, issues[0]!.related));
      } catch (error) {
        if (!(error instanceof Stop)) throw error;
        skipped.push(problem(need, error.code));
        return skipped;
      }
    }
  }

  solve(): SolveResult {
    const issues = this.search(
      this.request.roots.map((requirement) => ({ requirement, from: null, kind: 'root', chain: [] })),
    );
    if (issues)
      return failure(
        issues.some((issue) => issue.code === 'limit') ? 'limit' : issues.some(unknown) ? 'incomplete' : 'blocked',
        issues,
      );
    const skipped = this.optional();
    const { selected, cycles } = orderGraph(this.active, this.edges);
    return {
      status: 'resolved',
      selected,
      cycles,
      edges: this.edges,
      skipped,
      issues: [],
      lock: { version: 1, releases: selected.map(reference) },
    };
  }
}

// Tarjan's component stack yields referenced releases before their consumers. The selected release
// cap bounds recursion even when many distinct requirements name the same package.
function orderGraph(active: Map<string, Selection>, edges: SolveEdge[]) {
  const targets = new Map<string, string[]>();
  for (const { from, to } of edges) if (from && to) add(targets, from.packageId, to.packageId);
  const selected: PackageCandidate[] = [];
  const cycles: ReleaseRef[][] = [];
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const open = new Set<string>();
  function visit(id: string) {
    const index = indices.size;
    indices.set(id, index);
    low.set(id, index);
    stack.push(id);
    open.add(id);
    for (const child of targets.get(id) ?? []) {
      if (!indices.has(child)) {
        visit(child);
        low.set(id, Math.min(low.get(id)!, low.get(child)!));
      } else if (open.has(child)) low.set(id, Math.min(low.get(id)!, indices.get(child)!));
    }
    if (low.get(id) !== index) return;
    const component: ReleaseRef[] = [];
    while (stack.length) {
      const key = stack.pop()!;
      open.delete(key);
      const { candidate } = active.get(key)!;
      selected.push(candidate);
      component.push(reference(candidate));
      if (key === id) break;
    }
    if (component.length > 1 || targets.get(id)?.includes(id)) cycles.push(component);
  }
  for (const id of active.keys()) if (!indices.has(id)) visit(id);
  return { selected, cycles };
}

function failure(status: Exclude<SolveResult['status'], 'resolved'>, issues: SolveIssue[]): SolveResult {
  return { status, issues, selected: [], cycles: [], edges: [], skipped: [] };
}

/** Solve one supplied snapshot without I/O. A lock identifies the selected releases only. */
export function solvePackages(request: SolveRequest): SolveResult {
  try {
    return new Resolver(request).solve();
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return failure(error.code, error.need ? [problem(error.need, error.code)] : []);
  }
}
