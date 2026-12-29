import { minecraftContentKind, type MinecraftContentDesktopApi } from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import type { PickOpenPath } from '../rpc-types';
import { optionalText, text } from '../rpc-values';

type Content = Pick<
  Launcher['minecraftContent'],
  | 'read'
  | 'inspect'
  | 'install'
  | 'setEnabled'
  | 'openFolder'
  | 'search'
  | 'versions'
  | 'inspectOnline'
  | 'installOnline'
>;
type Request = {
  id: string;
  controller: AbortController;
  review?: { token: string; install: () => Promise<void> };
  installing?: boolean;
};

export function minecraftContentDesktop(
  core: { minecraftContent: Content },
  pick: PickOpenPath,
  openPath: (path: string) => Promise<string>,
): { [Key in keyof MinecraftContentDesktopApi]: (...args: unknown[]) => ReturnType<MinecraftContentDesktopApi[Key]> } {
  const content = core.minecraftContent;
  let current: Request | undefined;

  async function run<T>(
    requestId: unknown,
    work: (signal: AbortSignal, review: (install: () => Promise<void>) => string) => Promise<T>,
  ) {
    const request: Request = { id: text(requestId, 64), controller: new AbortController() };
    if (current?.installing) throw new Error('Wait for the ZIP import to finish.');
    current?.controller.abort();
    current = request;
    const { signal } = request.controller;
    try {
      const result = await work(signal, (install) => {
        signal.throwIfAborted();
        const token = randomUUID();
        request.review = { token, install };
        return token;
      });
      return signal.aborted ? null : result;
    } catch (error) {
      if (signal.aborted) return null;
      throw error;
    } finally {
      if (current === request && !request.review) current = undefined;
    }
  }

  return {
    readMinecraftContent(id, kind) {
      return content.read(text(id, 120), minecraftContentKind(kind));
    },
    searchMinecraftContent(id, type, query, requestId, cursor) {
      return run(requestId, (signal) =>
        content.search(
          text(id, 120),
          minecraftContentKind(type),
          text(query, 160, true),
          optionalText(cursor, 4),
          signal,
        ),
      );
    },
    listMinecraftContentVersions(id, type, projectId, requestId, cursor) {
      return run(requestId, (signal) =>
        content.versions(
          text(id, 120),
          minecraftContentKind(type),
          text(projectId, 32),
          optionalText(cursor, 4),
          signal,
        ),
      );
    },
    previewOnlineMinecraftContent(id, type, projectId, versionId, requestId) {
      return run(requestId, async (signal, review) => {
        const instance = text(id, 120);
        const kind = minecraftContentKind(type);
        const project = text(projectId, 32);
        const version = text(versionId, 32);
        const { preview, revision } = await content.inspectOnline(instance, kind, project, version, signal);
        const token = review(() => content.installOnline(instance, kind, project, version, revision, signal));
        return { ...preview, token };
      });
    },
    previewMinecraftContent(id, type, requestId) {
      return run(requestId, async (signal, review) => {
        const instance = text(id, 120);
        const kind = minecraftContentKind(type);
        const source = await pick({
          title: kind === 'shaderpacks' ? 'Choose a shader pack' : 'Choose a resource pack',
          properties: ['openFile'],
          filters: [{ name: 'Minecraft ZIP pack', extensions: ['zip'] }],
        });
        if (!source || signal.aborted) return null;
        const { preview, revision } = await content.inspect(instance, kind, source, signal);
        const token = review(() => content.install(instance, kind, source, revision, signal));
        return { ...preview, token };
      });
    },
    async importMinecraftContent(value) {
      const request = current;
      const review = request?.review;
      if (!request || !review || request.installing || review.token !== text(value, 64)) {
        throw new Error('Choose and review the ZIP again.');
      }
      request.installing = true;
      const { signal } = request.controller;
      try {
        await review.install();
        return true;
      } catch (error) {
        if (signal.aborted && error === signal.reason) return false;
        throw error;
      } finally {
        current = undefined;
      }
    },
    async cancelMinecraftContent(requestId) {
      if (current?.id === text(requestId, 64)) {
        current.controller.abort();
        if (!current.installing) current = undefined;
      }
    },
    async setMinecraftContentEnabled(id, kind, name, enabled, revision) {
      if (typeof enabled !== 'boolean') throw new Error('Choose whether to enable this pack.');
      await content.setEnabled(text(id, 120), minecraftContentKind(kind), text(name, 255), enabled, text(revision, 64));
    },
    openMinecraftContentFolder(id, kind) {
      return content.openFolder(text(id, 120), minecraftContentKind(kind), openPath);
    },
  };
}
