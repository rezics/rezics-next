import type {
  ExtensionDependency,
  ExtensionDependencyPlan,
  ExtensionManifest,
  ResolvedDependency,
  WorkbenchExtension,
} from '@rezics/launcher-contract';
import { satisfies } from 'semver';

type Entry = Pick<WorkbenchExtension, 'manifest' | 'enabled' | 'revision' | 'revocation'>;
type Edge = { request: ExtensionDependency; problem?: 'missing' | 'disabled' | 'revoked' | 'incompatible' };

function byId(a: ExtensionDependency, b: ExtensionDependency) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function difference(left: ExtensionDependency[], right: ExtensionDependency[]) {
  return left
    .filter(
      (a) =>
        !right.some(
          (b) => a.id === b.id && a.version === b.version && !!a.optional === !!b.optional && a.github === b.github,
        ),
    )
    .sort(byId);
}

/** One bounded, in-memory snapshot. No fetches, implicit game edges or changes to enabled preferences. */
export class DependencyGraph {
  private readonly nodes = new Map<string, Entry>();
  private readonly edges = new Map<string, Edge[]>();
  private readonly parents = new Map<string, string[]>();
  private readonly waiting = new Map<string, number>();
  private readonly paths = new Map<string, Map<string, string[]>>();

  constructor(
    entries: Entry[],
    private readonly matches = new Map<string, boolean>(),
  ) {
    // Keep the raw package revisions even when the caller projects edit revisions onto the public list.
    for (const { manifest, enabled, revision, revocation } of entries) {
      this.nodes.set(manifest.id, { manifest, enabled, revision, ...(revocation && { revocation }) });
    }
    const ready: string[] = [];
    for (const id of [...this.nodes.keys()].sort()) {
      const node = this.nodes.get(id)!;
      const edges = [...(node.manifest.dependencies ?? [])].sort(byId).map((request) => this.edge(request));
      this.edges.set(id, edges);
      let count = 0;
      for (const { request } of edges) {
        if (request.optional) continue;
        count++;
        const parents = this.parents.get(request.id) ?? [];
        parents.push(id);
        this.parents.set(request.id, parents);
      }
      this.waiting.set(id, count);
      if (this.active(id)) ready.push(id);
    }

    // Release each satisfied hard edge once. Remaining nodes depend on a blocker or a required cycle.
    for (const target of ready) {
      for (const parent of this.parents.get(target) ?? []) {
        const edge = this.edges.get(parent)!.find(({ request }) => request.id === target)!;
        if (edge.problem) continue;
        const count = this.waiting.get(parent)! - 1;
        this.waiting.set(parent, count);
        if (this.active(parent)) ready.push(parent);
      }
    }
  }

  private edge(request: ExtensionDependency): Edge {
    const target = this.nodes.get(request.id);
    if (!target) return { request, problem: 'missing' };
    if (target.revocation) return { request, problem: 'revoked' };
    if (!target.enabled) return { request, problem: 'disabled' };
    const version = target.manifest.version;
    const key = version + ' ' + request.version;
    if (!this.matches.has(key)) this.matches.set(key, satisfies(version, request.version));
    return this.matches.get(key) ? { request } : { request, problem: 'incompatible' };
  }

  private active(id: string) {
    const node = this.nodes.get(id);
    return !!node?.enabled && !node.revocation && this.waiting.get(id) === 0;
  }

  // Only viable required edges can close a cycle. Cache one shortest path per destination, never all paths.
  private path(start: string, end: string) {
    let paths = this.paths.get(start);
    if (!paths) {
      paths = new Map([[start, [start]]]);
      for (const [id, path] of paths) {
        for (const { request, problem } of this.edges.get(id)!) {
          if (!problem && !request.optional && !paths.has(request.id)) paths.set(request.id, [...path, request.id]);
        }
      }
      this.paths.set(start, paths);
    }
    return paths.get(end);
  }

  private resolve(owner: string, edge: Edge): ResolvedDependency {
    const { request, problem } = edge;
    const installedVersion = this.nodes.get(request.id)?.manifest.version;
    const details = { ...request, ...(installedVersion && { installedVersion }) };
    const chain = [owner, request.id];
    if (problem) return { ...details, status: problem, chain };
    if (this.active(request.id)) return { ...details, status: 'ready' };
    const cycle = !request.optional && this.path(request.id, owner);
    if (cycle) return { ...details, status: 'cycle', chain: [owner, ...cycle] };
    let id = request.id;
    const seen = new Set<string>();
    while (!seen.has(id)) {
      seen.add(id);
      const next = this.edges
        .get(id)!
        .find(({ request, problem }) => !request.optional && (problem || !this.active(request.id)))!;
      id = next.request.id;
      chain.push(id);
      if (next.problem) break;
    }
    return { ...details, status: 'blocked', chain };
  }

  private dependents(id: string) {
    const seen = new Set([id]);
    for (const target of seen) {
      for (const parent of this.parents.get(target) ?? []) seen.add(parent);
    }
    seen.delete(id);
    return [...seen].sort();
  }

  /** Loader activation follows only hard edges. Edits also bind displayed optional and reverse dependencies. */
  pins(id: string, review = false) {
    const seen = new Set([id]);
    if (review) for (const parent of this.dependents(id)) seen.add(parent);
    for (const owner of seen) {
      for (const { request } of this.edges.get(owner) ?? []) {
        if (!request.optional || (review && owner === id)) seen.add(request.id);
      }
    }
    return [...seen].sort().map((key) => [key, this.nodes.get(key)?.revision]);
  }

  plan(id: string): ExtensionDependencyPlan {
    return {
      blocked: !!this.nodes.get(id)?.revocation || this.waiting.get(id)! > 0,
      dependencies: this.edges.get(id)!.map((edge) => this.resolve(id, edge)),
      requiredBy: this.parents.get(id) ?? [],
      affected: this.active(id) ? this.dependents(id).filter((parent) => this.active(parent)) : [],
    };
  }

  preview(manifest: ExtensionManifest) {
    const id = manifest.id;
    const previous = this.nodes.get(id);
    const candidate = { manifest, enabled: previous?.enabled ?? true, revision: previous?.revision ?? '' };
    const after = new DependencyGraph([...this.nodes.values(), candidate], this.matches);
    const plan = after.plan(id);
    plan.affected = this.dependents(id).filter((parent) => this.active(parent) && !after.active(parent));
    const next = manifest.dependencies ?? [];
    const before = previous?.manifest.dependencies ?? [];
    plan.changes = { added: difference(next, before), removed: difference(before, next) };
    return { plan, pins: after.pins(id, true) };
  }
}
