import {
  isLibraryId,
  isLibraryRef,
  type BindingCandidate,
  type BindingEdit,
  type BindingOutcome,
  type BindingPlan,
} from '@rezics/library-contract';
import { belongs, candidate, Context } from './context.ts';
import { Handles } from './handles.ts';
import { inspect, locationOf, locationStatus, Unusable } from './locations.ts';
import { signature, type Reviewed } from './store.ts';

type Review = {
  items: Reviewed[];
  versions: Map<string, number>;
  outcomes?: BindingOutcome[];
  busy?: boolean;
};

function copyEdit(edit: BindingEdit, dataDir: string): BindingEdit {
  if (!edit || !isLibraryRef(edit.ref)) throw new Unusable('incompatible');
  const ref = { ...edit.ref };
  const { action } = edit;
  if (action === 'bind') {
    if (edit.preferred !== undefined && typeof edit.preferred !== 'boolean') throw new Unusable('incompatible');
    return { action, ref, location: locationOf(edit.location, dataDir), ...(edit.preferred && { preferred: true }) };
  }
  const { id, revision } = edit;
  if (!isLibraryId(id) || !Number.isSafeInteger(revision) || revision < 1) throw new Unusable('incompatible');
  if (action === 'replace') return { action, id, revision, ref, location: locationOf(edit.location, dataDir) };
  if (action === 'prefer' || action === 'remove') return { action, id, revision, ref };
  throw new Unusable('incompatible');
}

function failure(error: unknown): BindingOutcome {
  const status = locationStatus(error);
  return { status: status === 'unavailable' || status === 'missing' ? 'failed' : 'stale' };
}

export class Reviews {
  private readonly plans = new Handles<Review>(32);

  constructor(private readonly context: Context) {}

  close() {
    this.plans.clear();
  }

  async plan(input: BindingEdit[]): Promise<BindingPlan> {
    if (!Array.isArray(input) || !input.length || input.length > 32) throw new Unusable('incompatible');
    const edits = Array.from(input, (edit) => copyEdit(edit, this.context.options.dataDir));
    const evidence: BindingCandidate[] = [];
    const items: Reviewed[] = [];
    const versions = new Map<string, number>();
    const ids = new Set<string>();
    const preferences = new Set<string>();
    const { store } = this.context;
    for (const edit of edits) {
      const owner = this.context.owner(edit.ref.scope);
      if (!versions.has(owner)) versions.set(owner, store.version(owner));
      const destination = await this.context.read(edit.ref);
      const { ref, target } = destination;
      edit.ref = ref;
      if (edit.action === 'prefer' || (edit.action === 'bind' && edit.preferred)) {
        const key = JSON.stringify([owner, ref.resourceId, ref.targetId]);
        if (preferences.has(key)) throw new Unusable('incompatible');
        preferences.add(key);
      }
      const old = edit.action === 'bind' ? undefined : store.byId(owner, edit.id);
      if (edit.action !== 'bind') {
        if (!old || !belongs(old, destination) || old.revision !== edit.revision || ids.has(edit.id)) {
          throw new Unusable('changed');
        }
        ids.add(edit.id);
      }
      if (edit.action === 'remove') {
        items.push({ owner, edit, target, location: old!.location });
        evidence.push({ location: old!.location, evidence: 'Saved association' });
        continue;
      }
      const location = 'location' in edit ? edit.location : old!.location;
      if (location.kind !== (target.kind === 'repository' ? 'folder' : target.kind)) throw new Unusable('incompatible');
      const conflict = store.at(owner, ref.resourceId, target.id, location);
      if (conflict && conflict.id !== old?.id) throw new Unusable('changed');
      const repositoryId = target.kind === 'repository' ? ref.resourceId : target.repositoryId;
      const observation = await this.context.observe(owner, ref.scope, location, repositoryId);
      const same = old?.identity === observation.identity;
      if (edit.action === 'prefer' && (!same || old!.signature !== signature(target))) throw new Unusable('changed');
      evidence.push(candidate(location, observation, same || store.recognized(destination, observation.identity)));
      items.push({ owner, edit, target, location, observation });
    }
    const online = items.filter(({ edit }) => edit.ref.scope !== 'local');
    await Promise.all(online.map(({ edit }) => this.context.read(edit.ref)));
    for (const [owner, version] of versions) this.context.check(owner, version);
    const { id: planId, expiresAt } = this.plans.put({ items, versions });
    // Only the service keeps executable intent and object evidence.
    return structuredClone({ planId, edits, evidence, expiresAt });
  }

  private async validate(item: Reviewed, previous?: BindingOutcome): Promise<BindingOutcome | undefined> {
    const { edit, observation, location, owner } = item;
    if (previous && previous.status !== 'failed') {
      // Replays disclose the original outcome only to a still-authorized reader.
      const resource = await this.context.options.reader.get(edit.ref.scope, edit.ref.resourceId);
      if (!resource || resource.id !== edit.ref.resourceId) throw new Unusable('unavailable');
      return previous;
    }
    try {
      await this.context.read(edit.ref);
      if (!observation) return;
      const repositoryId = item.target.kind === 'repository' ? edit.ref.resourceId : item.target.repositoryId;
      const current = await this.context.observe(owner, edit.ref.scope, location, repositoryId);
      if (!('path' in location) || current.linked) await this.context.read(edit.ref);
      if (
        current.identity !== observation.identity ||
        current.branch !== observation.branch ||
        current.commit !== observation.commit
      )
        return { status: 'stale' };
    } catch (error) {
      return failure(error);
    }
  }

  async apply(id: string, beforeCommit?: () => void): Promise<BindingOutcome[]> {
    this.context.check();
    const plan = this.plans.get(id);
    if (plan.busy) throw new Unusable('unavailable');
    plan.busy = true;
    try {
      const results = await Promise.all(plan.items.map((item, i) => this.validate(item, plan.outcomes?.[i])));
      this.context.check();
      this.plans.get(id);
      // Other authority and instance checks may have yielded since the first file was examined.
      for (const [index, { location, observation }] of plan.items.entries()) {
        if (results[index] || !observation || !('path' in location)) continue;
        try {
          const current = inspect(location);
          if (
            current.identity !== observation.identity ||
            (!current.linked && (current.branch !== observation.branch || current.commit !== observation.commit))
          ) {
            results[index] = { status: 'stale' };
          }
        } catch (error) {
          results[index] = failure(error);
        }
      }
      beforeCommit?.();
      plan.outcomes = this.context.store.commit(plan.items, plan.versions, results);
      return structuredClone(plan.outcomes);
    } finally {
      plan.busy = false;
    }
  }
}
