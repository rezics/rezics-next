import { minecraftOfflineInput, type MinecraftOfflineApi } from '@rezics/launcher-contract';
import type { AutomationHandler } from '../automation-types';
import { record, text } from '../rpc-values';

export const minecraftAccountCommands = {
  'create-minecraft-offline-profile': {
    async run(core, input) {
      return { value: await core.createMinecraftOfflineProfile(minecraftOfflineInput(input, true)) };
    },
  },
  'edit-minecraft-offline-profile': {
    async run(core, input) {
      const { id, ...patch } = record(input);
      return { value: await core.editMinecraftOfflineProfile(text(id, 64), minecraftOfflineInput(patch, false)) };
    },
  },
} satisfies Record<string, AutomationHandler<MinecraftOfflineApi>>;
