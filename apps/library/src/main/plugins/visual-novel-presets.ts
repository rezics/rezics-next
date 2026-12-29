import { visualNovelPresetChange, type VisualNovelPresetsApi } from '@rezics/launcher-contract';
import type { Picker } from '../../shared/desktop';
import { text } from '../rpc-values';

export function visualNovelPresetsDesktop(
  core: VisualNovelPresetsApi,
  chosen: (value: unknown, field: Picker) => string,
  clearPaths: () => void,
) {
  return {
    readVisualNovelPresets: (id: unknown) => core.readVisualNovelPresets(text(id)),
    async editVisualNovelPresets(id: unknown, value: unknown, revision: unknown) {
      if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) {
        throw new Error('Review the current launch presets before editing.');
      }
      const change = visualNovelPresetChange(value, chosen);
      const next = await core.editVisualNovelPresets(text(id), change, revision);
      if (change.action === 'save') clearPaths();
      return next;
    },
  };
}
