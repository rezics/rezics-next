import type { MinecraftModelsDesktopApi, MinecraftModelToggle } from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import type { PickOpenPath } from '../rpc-types';
import { packageEnabled, record, text } from '../rpc-values';

type Service = Pick<Launcher['minecraftModels'], 'read' | 'inspect' | 'apply' | 'openFolder'>;
type Request = {
  id: string;
  controller: AbortController;
  applying?: boolean;
  review?: {
    token: string;
    instance: string;
    provider: string;
    input: string | MinecraftModelToggle;
    revision: string;
  };
};

export function minecraftModelsDesktop(
  core: { minecraftModels: Service },
  pick: PickOpenPath,
  openPath: (path: string) => Promise<string>,
): { [K in keyof MinecraftModelsDesktopApi]: (...args: unknown[]) => ReturnType<MinecraftModelsDesktopApi[K]> } {
  const models = core.minecraftModels;
  let current: Request | undefined;

  async function apply(value: unknown, importing: boolean) {
    const request = current;
    const review = request?.review;
    if (
      !request ||
      !review ||
      request.applying ||
      review.token !== text(value, 64) ||
      (typeof review.input === 'string') !== importing
    )
      throw new Error('Review this resource change again.');
    request.applying = true;
    const { signal } = request.controller;
    try {
      await models.apply(review.instance, review.provider, review.input, review.revision, signal);
      return true;
    } catch (error) {
      if (signal.aborted && error === signal.reason) return false;
      throw error;
    } finally {
      current = undefined;
    }
  }

  return {
    readMinecraftModels(id, provider) {
      return models.read(text(id, 120), provider === undefined ? 'ysm' : text(provider, 150));
    },
    async previewMinecraftModel(id, providerId, requestId, change) {
      const instance = text(id, 120);
      const provider = text(providerId, 150);
      const request: Request = { id: text(requestId, 64), controller: new AbortController() };
      if (current?.applying) throw new Error('Wait for the current resource change to finish.');
      current?.controller.abort();
      current = request;
      const { signal } = request.controller;
      try {
        let input: string | MinecraftModelToggle;
        if (change !== undefined) {
          const { name, revision, enabled } = record(change);
          input = { name: text(name, 4096), revision: text(revision, 64), enabled: packageEnabled(enabled) };
        } else {
          const ysm = provider === 'ysm';
          const source = await pick({
            title: ysm ? 'Choose a custom YSM model' : 'Choose a mod resource ZIP',
            properties: ['openFile'],
            filters: [
              { name: ysm ? 'YSM model or model ZIP' : 'ZIP resource', extensions: ysm ? ['ysm', 'zip'] : ['zip'] },
            ],
          });
          if (!source || signal.aborted) return null;
          input = source;
        }
        const { preview, revision } = await models.inspect(instance, provider, input, signal);
        if (signal.aborted) return null;
        const token = randomUUID();
        request.review = { token, instance, provider, input, revision };
        return { ...preview, token };
      } catch (error) {
        if (signal.aborted) return null;
        throw error;
      } finally {
        if (current === request && !request.review) current = undefined;
      }
    },
    importMinecraftModel: (token) => apply(token, true),
    setMinecraftModelEnabled: (token) => apply(token, false),
    async cancelMinecraftModel(requestId) {
      if (current?.id === text(requestId, 64)) {
        current.controller.abort();
        if (!current.applying) current = undefined;
      }
    },
    openMinecraftModelsFolder(id, provider) {
      return models.openFolder(text(id, 120), text(provider, 150), openPath);
    },
  };
}
