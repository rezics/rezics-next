import type { DeviceAccess } from '@rezics/launcher-core';
import { createKernelClient } from '@rezics/client';
import { rezicsSubjectIdPattern } from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import type {
  AgentAction,
  AgentEvent,
  AgentOffer,
  AgentReceipt,
  AgentReview,
  AgentState,
  CloudApi,
} from '../shared/agent-cloud';
import { agentOperations, desktopAgents, type AgentCommand } from './agent-commands';
import type { CloudContext } from './cloud-context';
import { text } from './rpc-values';

const libraryScopes = ['library_entry:read', 'library_entry:update'];
const actions: AgentAction[] = ['link', 'favorite', 'backup', 'library'];
const lifetime = 10 * 60_000;
const stale = new Error('The reviewed installation changed.');

type Plan = AgentReceipt & { subjectId: string; key: string; reviewId: string };
type Offer = {
  public: AgentOffer;
  instanceId: string;
  previous: string | null;
  revision: string;
  libraryRevision: string;
  signal: AbortSignal;
  plan?: Plan;
};

function receipt(plan: Plan): AgentReceipt {
  return {
    planId: plan.planId,
    state: plan.state,
    actions: [...plan.actions],
    completed: [...plan.completed],
    ...(plan.stoppedAt && { stoppedAt: plan.stoppedAt }),
  };
}

// Omission of the revision is the Kernel's create-only operation. Never edit an existing entry.
export async function collectSubject(
  origin: string,
  access: DeviceAccess,
  signal: AbortSignal,
  subjectId: string,
  key: string,
  fetcher?: typeof fetch,
) {
  const client = createKernelClient(origin.replace(/\/(?:v1\/?)?$/, ''), {
    fetch: access.signedFetch(fetcher),
  });
  const route = client.libraryEntries({ subjectId });
  const request = {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    redirect: 'error',
    cache: 'no-store',
  } as const;
  const current = await route.get({ query: { view: 'BASIC' }, fetch: request });
  signal.throwIfAborted();
  if (current.data?.libraryEntry?.subjectId === subjectId) return;
  if (current.status !== 404) throw new Error('Check Library access.');
  const result = await route.put(
    { state: 'planned' },
    { headers: { 'idempotency-key': JSON.stringify(key) }, fetch: request },
  );
  const entry = result.data?.libraryEntry;
  if (entry?.subjectId !== subjectId || entry.state !== 'planned') throw new Error('Check the Library entry.');
}

type Services = Pick<CloudContext, 'core' | 'tasks' | 'catalogUrl' | 'authorize' | 'currentAccount' | 'changed'> & {
  fetcher?: typeof fetch;
};

export function createCloud(ctx: Services) {
  const { core } = ctx;
  const history: AgentEvent[] = [];
  const close = new AbortController();
  let active: Offer | undefined;
  let opening = false;
  let running: Promise<void> | undefined;

  function record(plan: Plan, state: AgentState) {
    plan.state = state;
    history.unshift({ ...receipt(plan), at: Date.now() });
    if (history.length > 32) history.pop();
  }

  function current() {
    if (active && (active.signal.aborted || active.public.expiresAt <= Date.now()) && !running) {
      if (active.plan && active.plan.state !== 'done' && active.plan.state !== 'expired')
        record(active.plan, 'expired');
      active = undefined;
    }
    return active;
  }

  function review(): AgentReview {
    const offer = current();
    if (!offer) return { history };
    const { plan } = offer;
    return {
      history,
      offer: {
        ...offer.public,
        instanceId: offer.instanceId,
        previous: offer.previous,
        ...(plan && { plan: { ...receipt(plan), subjectId: plan.subjectId, reviewId: plan.reviewId } }),
      },
    };
  }

  async function apply(offer: Offer, plan: Plan) {
    const { signal, instanceId } = offer;
    delete plan.stoppedAt;
    record(plan, 'running');
    try {
      if (plan.actions.includes('library')) {
        const access = await ctx.authorize(libraryScopes);
        if (access.accountId !== ctx.currentAccount()?.accountId || access.signal.aborted) throw stale;
      }
      signal.throwIfAborted();
      const match = offer.public.matches.find(({ id }) => id === plan.subjectId);
      const [live] = await core.searchVisualNovelSubjects(plan.subjectId, signal);
      if (!live || !match || live.id !== match.id || live.title !== match.title) throw stale;
      for (const action of plan.actions) {
        if (plan.completed.includes(action)) continue;
        plan.stoppedAt = action;
        const settings = await core.readVisualNovelSettings(instanceId);
        signal.throwIfAborted();
        if (settings.revision !== offer.revision) throw stale;
        switch (action) {
          case 'link': {
            const result = await core.editVisualNovelSettings(
              instanceId,
              { subjectId: plan.subjectId },
              offer.revision,
              signal,
            );
            if (result.status === 'conflict' || (result.status === 'unchanged' && result.revision !== offer.revision))
              throw stale;
            offer.revision = result.revision;
            break;
          }
          case 'favorite': {
            const library = await core.library.list();
            signal.throwIfAborted();
            if (!library.favorites.includes(instanceId)) {
              if (library.revision !== offer.libraryRevision) throw stale;
              await core.library.edit(
                {
                  revision: offer.libraryRevision,
                  action: 'membership',
                  id: 'favorites',
                  instanceIds: [instanceId],
                  include: true,
                },
                signal,
              );
            }
            break;
          }
          case 'backup':
            await ctx.tasks.run({ kind: 'backup', instanceId, signal }, ({ signal, commit }) =>
              core.backupReviewedVisualNovel(instanceId, offer.revision, signal, commit),
            );
            break;
          case 'library': {
            const access = await ctx.authorize(libraryScopes);
            if (access.accountId !== ctx.currentAccount()?.accountId) throw stale;
            const request = AbortSignal.any([access.signal, signal]);
            request.throwIfAborted();
            await collectSubject(ctx.catalogUrl, access, request, plan.subjectId, plan.key, ctx.fetcher);
            break;
          }
        }
        plan.completed.push(action);
        delete plan.stoppedAt;
        record(plan, 'running');
      }
      record(plan, 'done');
    } catch (error) {
      // A delayed approval from the first review cannot authorize a retry.
      plan.reviewId = randomUUID();
      record(plan, signal.aborted ? 'expired' : error === stale ? 'stale' : 'blocked');
    } finally {
      ctx.changed();
    }
  }

  async function dispatch(command: AgentCommand, args: Record<string, unknown>) {
    const account = ctx.currentAccount();
    if (!account || account.signal.aborted || close.signal.aborted) return { state: 'desktop-required' };
    const offer = current();
    if (command === 'agent-discover') {
      if (Object.keys(args).length) throw new Error();
      if (!offer) return { state: 'offer-required', operations: agentOperations };
      const { offerId, expiresAt, matches, available } = offer.public;
      return {
        state: offer.plan?.state ?? 'offered',
        operations: agentOperations,
        offerId,
        expiresAt,
        available,
        subjectIds: matches.map(({ id }) => id),
        ...(offer.plan && { planId: offer.plan.planId }),
      };
    }
    if (command === 'agent-plan') {
      const { offerId, subjectId, favorite, backup, library } = args;
      if (
        Object.keys(args).length !== 5 ||
        !offer ||
        offer.public.offerId !== offerId ||
        typeof subjectId !== 'string' ||
        !offer.public.matches.some(({ id }) => id === subjectId) ||
        typeof favorite !== 'boolean' ||
        typeof backup !== 'boolean' ||
        typeof library !== 'boolean'
      )
        throw new Error();
      const requested = { link: true, favorite, backup, library };
      const selected = actions.filter((action) => requested[action]);
      if (selected.some((action) => !offer.public.available.includes(action))) throw new Error();
      if (offer.plan) {
        if (offer.plan.subjectId !== subjectId || offer.plan.actions.join() !== selected.join()) throw new Error();
        return receipt(offer.plan);
      }
      offer.plan = {
        planId: randomUUID(),
        key: randomUUID(),
        reviewId: randomUUID(),
        state: 'review',
        subjectId,
        actions: selected,
        completed: [],
      };
      record(offer.plan, 'review');
      return receipt(offer.plan);
    }
    if (Object.keys(args).length !== 1 || typeof args.planId !== 'string' || !rezicsSubjectIdPattern.test(args.planId))
      throw new Error();
    const plan = offer?.plan;
    if (!offer || !plan || plan.planId !== args.planId) {
      return history.find(({ planId }) => planId === args.planId) ?? { state: 'unknown' };
    }
    if (command === 'agent-apply' && plan.state === 'approved' && !running) {
      // Consume approval before yielding. A disconnected caller can retrieve the same receipt.
      running = apply(offer, plan).finally(() => {
        running = undefined;
      });
      await running;
    }
    account.signal.throwIfAborted();
    return receipt(plan);
  }

  const handlers: CloudApi = {
    async offerAgentGame(instanceId, query, allowLibrary) {
      if (opening || current()) throw new Error('Finish or withdraw the current offer first.');
      opening = true;
      try {
        const account = ctx.currentAccount();
        if (!account || typeof allowLibrary !== 'boolean') throw new Error();
        const id = text(instanceId, 120);
        const title = text(query, 120).trim();
        if (/[\\/\p{Cc}]/u.test(title)) throw new Error();
        const signal = AbortSignal.any([account.signal, close.signal]);
        const settings = await core.readVisualNovelSettings(id);
        const local = await core.library.list();
        const available: AgentAction[] = actions.filter(
          (action) => action !== 'library' && (action !== 'favorite' || !local.issue),
        );
        if (allowLibrary) {
          const access = await ctx.authorize(libraryScopes);
          if (access.accountId !== account.accountId || access.signal.aborted) throw new Error();
          available.push('library');
        }
        signal.throwIfAborted();
        const matches = (await core.searchVisualNovelSubjects(title, signal))
          .filter(
            ({ id, title }) =>
              typeof id === 'string' &&
              rezicsSubjectIdPattern.test(id) &&
              typeof title === 'string' &&
              title.length <= 300,
          )
          .slice(0, 8)
          .map(({ id, title }) => ({ id, title }));
        signal.throwIfAborted();
        if (!matches.length) throw new Error();
        active = {
          instanceId: id,
          previous: settings.subjectId ?? null,
          revision: settings.revision,
          libraryRevision: local.revision,
          public: { offerId: randomUUID(), expiresAt: Date.now() + lifetime, matches, available },
          signal: AbortSignal.any([signal, AbortSignal.timeout(lifetime)]),
        };
        return review();
      } catch {
        throw new Error('Check the installed novel, public title or Subject ID and selected Library permissions.');
      } finally {
        opening = false;
      }
    },
    async readAgentReview() {
      return review();
    },
    async approveAgentPlan(reviewId) {
      const plan = current()?.plan;
      if (!plan || plan.reviewId !== reviewId || (plan.state !== 'review' && plan.state !== 'blocked')) {
        throw new Error('Review the current plan before approving.');
      }
      record(plan, 'approved');
      return review();
    },
    async withdrawAgentGame(offerId) {
      const offer = current();
      if (!offer || offer.public.offerId !== offerId || running) throw new Error('Refresh the agent review.');
      if (offer.plan && offer.plan.state !== 'done') record(offer.plan, 'withdrawn');
      active = undefined;
      return review();
    },
  };
  desktopAgents.set(core, dispatch);
  return {
    handlers,
    async abandonRendererRequests() {
      close.abort();
      if (desktopAgents.get(core) === dispatch) desktopAgents.delete(core);
      await running;
      active = undefined;
      history.length = 0;
    },
  };
}
