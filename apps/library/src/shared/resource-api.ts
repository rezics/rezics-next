import type { LibraryDesktopApi } from '@rezics/library-contract';

export type ResourceBridge = {
  resourceCall(accountId: string | null, command: keyof LibraryDesktopApi, args: unknown[]): Promise<unknown>;
};

/** Capture the account that rendered the controls. Never retarget a pending request after sign-in. */
export function createLibraryDesktopApi(api: ResourceBridge, accountId: string | null): LibraryDesktopApi {
  function invoke<K extends keyof LibraryDesktopApi>(key: K, ...args: Parameters<LibraryDesktopApi[K]>) {
    return api.resourceCall(accountId, key, args) as ReturnType<LibraryDesktopApi[K]>;
  }

  return {
    teams: (...args) => invoke('teams', ...args),
    page: (...args) => invoke('page', ...args),
    shelf: (...args) => invoke('shelf', ...args),
    find: (...args) => invoke('find', ...args),
    get: (...args) => invoke('get', ...args),
    save: (...args) => invoke('save', ...args),
    list: (...args) => invoke('list', ...args),
    resolve: (...args) => invoke('resolve', ...args),
    identify: (...args) => invoke('identify', ...args),
    discover: (...args) => invoke('discover', ...args),
    match: (...args) => invoke('match', ...args),
    plan: (...args) => invoke('plan', ...args),
    apply: (...args) => invoke('apply', ...args),
    pick: (...args) => invoke('pick', ...args),
    choices: (...args) => invoke('choices', ...args),
    open: (...args) => invoke('open', ...args),
  };
}
