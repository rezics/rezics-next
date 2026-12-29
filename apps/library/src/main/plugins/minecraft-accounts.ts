import { minecraftOfflineInput, type MinecraftOfflineApi } from '@rezics/launcher-contract';
import type { PluginRpcHandlers } from '../rpc-types';
import { text } from '../rpc-values';

export function minecraftAccountDesktop(
  core: MinecraftOfflineApi,
): Pick<PluginRpcHandlers<'minecraft'>, keyof MinecraftOfflineApi> {
  return {
    createMinecraftOfflineProfile: (input) => core.createMinecraftOfflineProfile(minecraftOfflineInput(input, true)),
    editMinecraftOfflineProfile: (id, input) =>
      core.editMinecraftOfflineProfile(text(id, 64), minecraftOfflineInput(input, false)),
  };
}
