import type { DeviceAccess } from '@rezics/launcher-core';
import { createKernelClient } from '@rezics/client';
import { rezicsSubjectIdPattern, type Session } from '@rezics/launcher-contract';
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
import { overlayRecovery } from '../shared/overlay-recovery';
import { agentOperations, desktopAgents, type AgentCommand } from './agent-commands';
import type { CloudContext } from './cloud-context';
import type { PreparedRepair } from './plugins/local-game';
import { text } from './rpc-values';

const libraryScopes = ['library_entry:read', 'library_entry:update'];
const actions = ['link', 'favorite', 'backup', 'library'] as const;
const lifetime = 10 * 60_000;
const stale = new Error('The reviewed installation changed.');
const overlayOfferRequired = {
  state: 'offer-required',
  next: 'Ask the player to share Overlay status for the intended session in Agent review.',
};

type Plan = AgentReceipt & { subjectId?: string; key: string; reviewId: string };
type Target =
  | { kind: 'novel'; previous: string | null; revision: string; libraryRevision: string }
  | { kind: 'repair'; repair: PreparedRepair }
  | { kind: 'overlay'; sessionId: string };
type Offer = {
  public: AgentOffer;
  instanceId: string;
  target: Target;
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

type Services = Pick<
  CloudContext,
  'core' | 'tasks' | 'catalogUrl' | 'authorize' | 'currentAccount' | 'changed' | 'prepareAgentRepair'
> & {
  overlay?: Pick<CloudContext['overlay'], 'status'>;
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

  function overlayStatus(sessionId: string) {
    const status = ctx.overlay?.status();
    return status && status.state !== 'inactive' && status.sessionId === sessionId ? status : undefined;
  }

  function liveOverlay(session: Session | null, instanceId: string, sessionId: string) {
    if (!session?.pid || session.protection || session.instanceId !== instanceId || session.sessionId !== sessionId)
      return;
    return overlayStatus(sessionId);
  }

  function current() {
    if (active?.target.kind === 'overlay' && !overlayStatus(active.target.sessionId)) active = undefined;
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
        previous: offer.target.kind === 'novel' ? offer.target.previous : null,
        ...(offer.target.kind === 'repair' && { repair: offer.target.repair.review }),
        ...(plan && {
          plan: { ...receipt(plan), ...(plan.subjectId && { subjectId: plan.subjectId }), reviewId: plan.reviewId },
        }),
      },
    };
  }

  function beginOffer() {
    if (opening || current()) throw new Error('Finish or withdraw the current offer in Agent review first.');
    const account = ctx.currentAccount();
    if (!account || account.signal.aborted || close.signal.aborted) throw new Error('Reconnect your account.');
    opening = true;
    return account;
  }

  function issue(
    signal: AbortSignal,
    instanceId: string,
    target: Target,
    available: AgentOffer['available'],
    matches: AgentOffer['matches'] = [],
  ) {
    signal.throwIfAborted();
    close.signal.throwIfAborted();
    active = {
      instanceId,
      target,
      public: { offerId: randomUUID(), expiresAt: Date.now() + lifetime, matches, available },
      signal: AbortSignal.any([signal, close.signal, AbortSignal.timeout(lifetime)]),
    };
    return review();
  }

  async function apply(offer: Offer, plan: Plan) {
    const { signal, instanceId, target } = offer;
    delete plan.stoppedAt;
    record(plan, 'running');
    try {
      signal.throwIfAborted();
      if (target.kind === 'repair') {
        plan.stoppedAt = 'repair';
        // A failed location check needs a new picker review, never a blind retry.
        await target.repair.apply(signal);
        plan.completed.push('repair');
        delete plan.stoppedAt;
        record(plan, 'done');
        return;
      }
      if (target.kind !== 'novel' || !plan.subjectId) throw stale;
      if (plan.actions.includes('library')) {
        const access = await ctx.authorize(libraryScopes);
        if (access.accountId !== ctx.currentAccount()?.accountId || access.signal.aborted) throw stale;
      }
      signal.throwIfAborted();
      const match = offer.public.matches.find(({ id }) => id === plan.subjectId);
      const [live] = (await core.searchVisualNovelSubjects(plan.subjectId, signal)).matches;
      if (!live || !match || live.id !== match.id || live.title !== match.title) throw stale;
      for (const action of plan.actions) {
        if (plan.completed.includes(action)) continue;
        plan.stoppedAt = action;
        const settings = await core.readVisualNovelSettings(instanceId);
        signal.throwIfAborted();
        if (settings.revision !== target.revision) throw stale;
        switch (action) {
          case 'link': {
            const result = await core.editVisualNovelSettings(
              instanceId,
              { subjectId: plan.subjectId },
              target.revision,
              signal,
            );
            if (result.status === 'conflict' || (result.status === 'unchanged' && result.revision !== target.revision))
              throw stale;
            target.revision = result.revision;
            break;
          }
          case 'favorite': {
            const library = await core.library.list();
            signal.throwIfAborted();
            if (!library.favorites.includes(instanceId)) {
              if (library.revision !== target.libraryRevision) throw stale;
              await core.library.edit(
                {
                  revision: target.libraryRevision,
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
              core.backupReviewedVisualNovel(instanceId, target.revision, signal, commit),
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
      record(plan, signal.aborted ? 'expired' : target.kind === 'repair' || error === stale ? 'stale' : 'blocked');
    } finally {
      if (target.kind === 'novel') ctx.changed();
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
    if (command === 'agent-overlay') {
      if (Object.keys(args).length !== 1 || typeof args.offerId !== 'string') throw new Error();
      if (!offer || offer.target.kind !== 'overlay' || args.offerId !== offer.public.offerId)
        return overlayOfferRequired;
      const status = liveOverlay(await core.currentSession(), offer.instanceId, offer.target.sessionId);
      if (current() !== offer || !status) return overlayOfferRequired;
      // Never forward a session, shortcut, game identifier or raw bridge response.
      switch (status.state) {
        case 'ready':
          return { state: 'ready', next: 'Use the configured shortcut while the game is in the foreground.' };
        case 'starting':
          return { state: 'starting', next: 'Wait for startup and check again with the same offer.' };
        case 'disabled':
          return { state: 'disabled', next: 'Enable Overlay in Extensions → Overlay settings if desired.' };
        case 'failed':
          return { state: 'failed', reason: status.reason, next: overlayRecovery[status.reason] };
      }
    }
    if (command === 'agent-plan') {
      if (!offer || args.offerId !== offer.public.offerId || offer.target.kind === 'overlay') throw new Error();
      let subjectId: string | undefined;
      let selected: AgentAction[];
      if (offer.target.kind === 'repair') {
        if (Object.keys(args).length !== 1) throw new Error();
        selected = ['repair'];
      } else {
        const { favorite, backup, library } = args;
        if (
          Object.keys(args).length !== 5 ||
          typeof args.subjectId !== 'string' ||
          !offer.public.matches.some(({ id }) => id === args.subjectId) ||
          typeof favorite !== 'boolean' ||
          typeof backup !== 'boolean' ||
          typeof library !== 'boolean'
        )
          throw new Error();
        subjectId = args.subjectId;
        const requested = { link: true, favorite, backup, library };
        selected = actions.filter((action) => requested[action]);
      }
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
        ...(subjectId && { subjectId }),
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
      const account = beginOffer();
      try {
        if (typeof allowLibrary !== 'boolean') throw new Error();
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
        const matches = (await core.searchVisualNovelSubjects(title, signal)).matches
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
        return issue(
          signal,
          id,
          {
            kind: 'novel',
            previous: settings.subjectId ?? null,
            revision: settings.revision,
            libraryRevision: local.revision,
          },
          available,
          matches,
        );
      } catch {
        throw new Error('Check the installed novel, public title or Subject ID and selected Library permissions.');
      } finally {
        opening = false;
      }
    },
    async offerAgentRepair(instanceId, patch, revision, reviewed) {
      const account = beginOffer();
      try {
        if (!ctx.prepareAgentRepair) throw new Error('Open local game settings on this desktop.');
        const id = text(instanceId, 120);
        const repair = await ctx.prepareAgentRepair(id, patch, revision, reviewed);
        return issue(account.signal, id, { kind: 'repair', repair }, ['repair']);
      } finally {
        opening = false;
      }
    },
    async offerAgentOverlay(instanceId, sessionId) {
      const account = beginOffer();
      try {
        if (!liveOverlay(await core.currentSession(), instanceId, sessionId))
          throw new Error('Choose the current game session with Overlay available.');
        return issue(account.signal, instanceId, { kind: 'overlay', sessionId }, ['overlay']);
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
