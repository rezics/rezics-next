import { localGameSettingsPatch, type LocalGameApi } from '@rezics/launcher-contract';
import type { Picker } from '../../shared/desktop';
import type { DesktopRpcHandlers } from '../rpc-types';
import { text } from '../rpc-values';

export function localGameDesktop(
  core: LocalGameApi,
  chosen: (value: unknown, field: Picker) => string,
  clearPaths: () => void,
  publishInstalled: () => void,
): { handlers: Pick<DesktopRpcHandlers, keyof LocalGameApi> } {
  return {
    handlers: {
      readLocalGameSettings: (id) => core.readLocalGameSettings(text(id)),
      async updateLocalGameSettings(id, value, revision) {
        if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/u.test(revision)) {
          throw new Error('Read the current game settings before editing them.');
        }
        const instance = await core.updateLocalGameSettings(text(id), localGameSettingsPatch(value, chosen), revision);
        clearPaths();
        publishInstalled();
        return instance;
      },
    },
  };
}
