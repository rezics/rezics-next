import type { Launcher } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { guestAccess, networkWarning, type ProtectedGameDesktopApi } from '../shared/protected-game';
import type { DesktopRpcHandlers } from './rpc-types';

type Review = Awaited<ReturnType<Launcher['reviewProtectedGame']>>;
type Approval = (message: string, detail: string, accept: string) => Promise<boolean>;
type Core = Pick<Launcher, 'reviewProtectedGame' | 'launchProtectedGame' | 'currentSession' | 'confirmGameClosed'>;

function isRequestId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(value);
}

export function protectedGameDesktop(core: Core, approve: Approval) {
  let generation = 0;
  let current:
    | {
        requestId: string;
        controller: AbortController;
        ready?: { ticket: string; review: Review };
      }
    | undefined;
  const stale = 'Review protected play again for this installation.';
  function abandon() {
    generation++;
    current?.controller.abort(new Error(stale));
    current = undefined;
  }

  const handlers: Pick<DesktopRpcHandlers, keyof ProtectedGameDesktopApi | 'confirmGameClosed'> = {
    async reviewProtectedGame(id, requestId, ...extra) {
      if (
        extra.length ||
        typeof id !== 'string' ||
        !/^game-[a-zA-Z0-9_-]{1,115}$/u.test(id) ||
        !isRequestId(requestId) ||
        current?.requestId === requestId
      )
        throw new Error(stale);
      abandon();
      const controller = new AbortController();
      current = { requestId, controller };
      const review = await core.reviewProtectedGame(id, controller.signal);
      if (current?.controller !== controller || review.id !== id) throw new Error(stale);
      const ticket = randomUUID();
      current.ready = { ticket, review };
      return {
        ticket,
        platform: review.platform,
        directory: basename(review.directory),
        executable: basename(review.executable),
      };
    },
    async discardProtectedGame(requestId, ...extra) {
      if (extra.length || !isRequestId(requestId)) throw new Error(stale);
      if (current?.requestId === requestId) abandon();
    },
    async launchProtectedGame(ticket, network, ...extra) {
      if (!current?.ready || current.ready.ticket !== ticket || extra.length || typeof network !== 'boolean')
        throw new Error(stale);
      const { review } = current.ready;
      current = undefined;
      const request = generation;
      const accepted = await approve(
        'Start one protected run?',
        [
          network ? networkWarning + '. The game can send any file it can read.' : 'Networking is off for this run.',
          `Executable\n${review.executable}`,
          `Read-only game folder and all its contents\n${review.directory}`,
          `Writable saves, including existing files\n${review.saves}`,
          ...guestAccess(review.platform, basename(review.executable)),
          'Use only a portable game with its own files. No installers, launch arguments, Launcher profile or Overlay.',
        ].join('\n\n'),
        'Start protected',
      );
      if (!accepted || generation !== request) return false;
      await core.launchProtectedGame(review.id, review.revision, network);
      return true;
    },
    async confirmGameClosed(id, ...extra) {
      if (extra.length || typeof id !== 'string' || !id || id.length > 256)
        throw new Error('Select the current session.');
      const session = await core.currentSession();
      if (session?.sessionId !== id) throw new Error('That game session is no longer running.');
      // Never queue a premature confirmation that could reach the host after the client exits.
      if (session.protection && session.pid !== 0) {
        throw new Error('Wait for the sandbox client to close before confirming.');
      }
      if (session.protection?.platform === 'linux' && session.lifetime === 'interrupted') {
        const request = generation;
        const confirmed = await approve(
          'Is the Linux sandbox closed?',
          'Confirm only after all game processes have closed. Back up saves manually after clearing this session.',
          'Sandbox is closed',
        );
        if (!confirmed || generation !== request) return;
      }
      if (session.protection?.platform === 'win32') {
        const request = generation;
        const confirmed = await approve(
          'Is Windows Sandbox closed?',
          'Finish saving, close the entire Sandbox window and confirm discard. If startup failed, make sure no Sandbox is open. Ending this session releases the save lock.',
          'Sandbox is closed',
        );
        if (!confirmed || generation !== request) return;
      }
      return core.confirmGameClosed(id);
    },
  };
  return { handlers, abandon };
}
