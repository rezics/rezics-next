import type { MinecraftJarDesktopApi } from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import type { PickOpenPath } from '../rpc-types';
import { text } from '../rpc-values';

type Service = Pick<Launcher['minecraftJars'], 'inspect' | 'install'>;
type Ticket = {
  token: string;
  file: string;
  checked: Awaited<ReturnType<Service['inspect']>>;
};
type Request = {
  id: string;
  instanceId: string;
  controller: AbortController;
  ticket?: Ticket;
  installing?: boolean;
  committing?: boolean;
};

function safeFailure(error: unknown): never {
  if (error instanceof Error && !('path' in error) && !('syscall' in error)) throw error;
  throw new Error('The local JAR or installation files are unavailable. Choose the JAR and review it again.');
}

export function minecraftJarDesktop(
  core: { minecraftJars: Service },
  pick: PickOpenPath,
): {
  [K in keyof MinecraftJarDesktopApi]: (...args: unknown[]) => ReturnType<MinecraftJarDesktopApi[K]>;
} {
  let current: Request | undefined;
  return {
    async previewMinecraftJar(id, requestId) {
      const instanceId = text(id);
      const request: Request = { id: text(requestId, 64), instanceId, controller: new AbortController() };
      if (current?.installing) throw new Error('Wait for the current mod installation to finish.');
      current?.controller.abort();
      current = request;
      const { signal } = request.controller;
      try {
        const file = await pick({
          title: 'Review a Minecraft mod',
          properties: ['openFile'],
          filters: [{ name: 'Minecraft JAR', extensions: ['jar'] }],
        });
        if (!file || signal.aborted) return null;
        const checked = await core.minecraftJars.inspect(instanceId, file, signal);
        if (signal.aborted) return null;
        if (checked.plan.instanceId !== instanceId) throw new Error('Choose a JAR for the current instance.');
        const token = randomUUID();
        request.ticket = { token, file, checked };
        return { ...checked.plan, token };
      } catch (error) {
        if (signal.aborted) return null;
        return safeFailure(error);
      } finally {
        if (current === request && !request.ticket) current = undefined;
      }
    },
    async confirmMinecraftJar(id, value, allowCode) {
      const instanceId = text(id);
      const token = text(value, 64);
      const request = current;
      const ticket = request?.ticket;
      if (
        !request ||
        !ticket ||
        request.instanceId !== instanceId ||
        ticket.token !== token ||
        request.installing ||
        request.controller.signal.aborted
      ) {
        throw new Error('Choose the JAR and review it again for this instance.');
      }
      if (allowCode !== true) throw new Error('Allow this mod to run code before installing it.');
      if (ticket.checked.plan.conflicts.length) throw new Error('Resolve the conflicts and review the JAR again.');
      request.installing = true;
      const { signal } = request.controller;
      try {
        await core.minecraftJars.install(instanceId, ticket.file, ticket.checked, {
          signal,
          beginCommit() {
            signal.throwIfAborted();
            request.committing = true;
          },
        });
        return true;
      } catch (error) {
        if (signal.aborted && !request.committing) return false;
        return safeFailure(error);
      } finally {
        if (current === request) current = undefined;
      }
    },
    async cancelMinecraftJar(requestId) {
      const id = text(requestId, 64);
      if (!current || current.id !== id || current.committing) return false;
      current.controller.abort();
      if (!current.installing) current = undefined;
      return true;
    },
  };
}
