import { accountStorage } from './save-inventory';
import { createCloud as agent } from './agent-cloud';
import { cloudCommands, type CloudCommand, type CloudCommands } from '../shared/cloud';
import type { CloudContext } from './cloud-context';
import { createCloud as activity } from './activity-cloud';
import { createCloud as library } from './library-cloud';
import { createCloud as profiles } from './profiles-cloud';
import { createCloud as saves } from './saves-cloud';
import { createCloud as sync } from './sync-cloud';
import { createSyncQueue } from './sync-queue';

const commands = new Set<string>(cloudCommands);
if (commands.size !== cloudCommands.length) throw new Error('Duplicate account command.');

function isCommand(name: unknown): name is CloudCommand {
  return typeof name === 'string' && commands.has(name);
}

type Services = Omit<CloudContext, 'sync'>;
type Group = {
  handlers: Partial<CloudCommands>;
  abandonRendererRequests?(): void | Promise<void>;
};

function accountServices(services: Services, accountId: string, signal: AbortSignal) {
  function check() {
    if (signal.aborted || services.currentAccount()?.accountId !== accountId)
      throw new Error('The active account changed. Review this action again.');
  }

  const session: Services = {
    ...services,
    currentAccount: () => {
      if (signal.aborted || services.currentAccount()?.accountId !== accountId) return undefined;
      return { accountId, signal };
    },
    async authorize(scopes) {
      check();
      const access = await services.authorize(scopes);
      check();
      if (access.accountId !== accountId) throw new Error('Check your active REZICS account.');
      return { ...access, signal: AbortSignal.any([access.signal, signal]) };
    },
  };
  const queue = createSyncQueue(session);
  // The application queue owns payloads and replay. The local task records only the delivery attempt.
  function deliver<T>(send: () => Promise<T>) {
    return session.tasks.run({ kind: 'sync', signal }, async ({ commit }) => {
      check();
      commit();
      return send();
    });
  }
  const context: CloudContext = {
    ...session,
    sync: {
      ...queue,
      send: (...args) => deliver(() => queue.send(...args)),
      flush: (...args) => deliver(() => queue.flush(...args)),
      clear: (...args) => deliver(() => queue.clear(...args)),
    },
  };
  const groups: Group[] = [
    accountStorage(context),
    agent(context),
    activity(context),
    library(context),
    profiles(context),
    saves(context),
    sync(context),
  ];
  const handlers: Partial<CloudCommands> = Object.assign({}, ...groups.map((group) => group.handlers));
  return {
    signal,
    accountId,
    async run(name: CloudCommand, args: unknown[]) {
      check();
      const handler = handlers[name];
      if (typeof handler !== 'function') throw new Error('This account action is unavailable.');
      // Each operation validates its own untrusted arguments before touching any data.
      const result: unknown = await Reflect.apply(handler, handlers, args);
      check();
      return result;
    },
    async close() {
      await Promise.allSettled(groups.map(async (group) => group.abandonRendererRequests?.()));
    },
  };
}

export function cloudRpc(services: Services) {
  let active: ReturnType<typeof accountServices> | undefined;
  let lifetime = new AbortController();
  const pending = new Set<Promise<unknown>>();

  function release() {
    const previous = active;
    if (!previous) return;
    active = undefined;
    lifetime.abort();
    lifetime = new AbortController();
    return previous?.close();
  }

  return {
    async runCloudCommand(accountId: unknown, name: unknown, args: unknown, ...extra: unknown[]) {
      const current = services.currentAccount();
      if (
        !current ||
        current.signal.aborted ||
        current.accountId !== accountId ||
        !isCommand(name) ||
        !Array.isArray(args) ||
        extra.length
      )
        throw new Error('Open this action with the selected REZICS account.');

      if (!active || active.accountId !== accountId || active.signal.aborted) {
        void release();
        const signal = AbortSignal.any([lifetime.signal, current.signal]);
        active = accountServices(services, current.accountId, signal);
        // Expire review state and any local agent offer even if no other account opens the panel.
        signal.addEventListener(
          'abort',
          () => {
            if (active?.signal === signal) void release();
          },
          { once: true },
        );
      }
      const request = active.run(name, args);
      pending.add(request);
      try {
        return await request;
      } finally {
        pending.delete(request);
      }
    },
    async abandonRendererRequests() {
      await Promise.allSettled([release(), ...pending]);
    },
  };
}
