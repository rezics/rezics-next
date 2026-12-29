import type {
  BindingLocation,
  BindingOutcome,
  BindingPlan,
  LibraryReader,
  LibraryResource,
} from '@rezics/library-contract';
import { invalid, LibraryRefusal } from './automation-library-access';
import type { LibraryCall } from './automation-library';
import { record, text } from './rpc-values';
import type { AutomationResult } from './automation-types';

type Review = {
  plan: BindingPlan;
  epoch: string;
  offerId: string | undefined;
  proposed: unknown[];
  previous: (BindingLocation | undefined)[];
  state: 'planned' | 'running' | 'done' | 'partial' | 'uncertain';
  outcomes?: BindingOutcome[];
};

const missing = new LibraryRefusal('plan-required', 'List current bindings and make a fresh plan.');

// An inspect or replay must check present membership even when this host has the previous receipt.
async function readSources(reader: LibraryReader, { edits }: BindingPlan) {
  const sources = new Map<string, LibraryResource>();
  for (const { ref } of edits) {
    const key = ref.scope + '/' + ref.resourceId;
    if (!sources.has(key)) {
      const resource = await reader.get(ref.scope, ref.resourceId);
      if (!resource) throw missing;
      sources.set(key, resource);
    }
  }
  return edits.map(({ ref }) => {
    const resource = sources.get(ref.scope + '/' + ref.resourceId)!;
    const target = ref.targetId ? resource.targets.find((item) => item.id === ref.targetId) : resource.targets[0];
    return { resource: resource.name, revision: resource.revision, target: target?.name };
  });
}

function report(review: Review): AutomationResult {
  const { plan, state, outcomes, offerId } = review;
  const { planId, expiresAt } = plan;
  const retryable =
    state === 'uncertain' || (state === 'partial' && !!outcomes?.some((row) => row.status === 'failed'));
  return {
    value: {
      ...(offerId ? { planId, expiresAt, edits: review.proposed } : plan),
      state,
      retryable,
      ...(outcomes && { outcomes: offerId ? outcomes.map(({ status }) => ({ status })) : outcomes }),
    },
    partial: state === 'partial' || state === 'uncertain',
  };
}

export class LibraryPlans {
  private readonly reviews = new Map<string, Review>();

  forget(offerId: string) {
    for (const [key, review] of this.reviews) if (review.offerId === offerId) this.reviews.delete(key);
  }

  expire(epoch: string) {
    for (const [key, review] of this.reviews) {
      if (review.epoch !== epoch || review.plan.expiresAt <= Date.now()) this.reviews.delete(key);
    }
  }

  async plan({ session, access, check }: LibraryCall, proposed: unknown[]) {
    if (!Array.isArray(proposed) || proposed.length < 1 || proposed.length > 32) throw invalid;
    const edits = await Promise.all(proposed.map((edit) => access.edit(edit)));
    check();
    const plan = await session.bindings.plan(edits);
    check();
    const previous = proposed.map((item) => access.previous(item));
    const review: Review = {
      plan,
      epoch: session.epoch,
      offerId: access.offer?.id,
      // Keep handles opaque while reporting the exact target and revision pinned by the service.
      proposed: access.offer ? proposed.map((row, index) => ({ ...record(row), ref: plan.edits[index]!.ref })) : [],
      previous,
      state: 'planned',
    };
    if (this.reviews.size >= 32) this.reviews.delete(this.reviews.keys().next().value!);
    this.reviews.set(plan.planId, review);
    return report(review);
  }

  async use({ session, access, check, approve }: LibraryCall, operation: 'inspect' | 'apply' | 'retry', id: unknown) {
    const review = this.reviews.get(text(id, 120));
    if (
      !review ||
      review.epoch !== session.epoch ||
      review.offerId !== access.offer?.id ||
      review.plan.expiresAt <= Date.now()
    )
      throw missing;
    const { plan } = review;
    const labels = await readSources(session.reader, plan);
    check();
    if (operation === 'inspect' || review.state === 'running' || review.state === 'done') return report(review);
    const retry = operation === 'retry';
    if (retry && review.state === 'planned')
      throw new LibraryRefusal('apply-required', 'Apply the reviewed plan first.');
    if (!retry && review.state !== 'planned') return report(review);
    const pending = plan.edits.flatMap((edit, index) =>
      !review.outcomes || review.outcomes[index]?.status === 'failed'
        ? [{ ...labels[index], previous: review.previous[index], change: edit, evidence: plan.evidence?.[index] }]
        : [],
    );
    if (!pending.length) return report(review);

    const previous = review.state;
    review.state = 'running';
    try {
      await approve(
        retry ? 'Retry the unfinished device changes?' : 'Apply these device changes?',
        'This changes local associations only. Files stay in place. No game or tool starts.',
        pending,
        retry ? 'Retry changes' : 'Apply changes',
      );
      check();
      if (plan.expiresAt <= Date.now()) throw missing;
    } catch (error) {
      review.state = previous;
      throw error;
    }

    // The binding owner retains original identities and never repeats saved, removed or stale edits.
    try {
      const rows = await session.bindings.apply(plan.planId, check);
      review.outcomes = rows;
      review.state = rows.every(({ status }) => status === 'saved' || status === 'removed') ? 'done' : 'partial';
    } catch {
      review.state = 'uncertain';
    }
    check();
    return report(review);
  }
}
