import type { VisualNovelPresets, VisualNovelPresetsApi } from '@rezics/launcher-contract';

export function presetFixture(missing = false, argumentCount = 0): VisualNovelPresetsApi {
  const saved = new Map<string, VisualNovelPresets>();
  const translated = 'fede4729-ec74-4817-a80b-f68167671e50';
  function read(id: string): VisualNovelPresets {
    const folder = 'D:/Novels/' + id;
    const example = id === 'game-night-train';
    return (
      saved.get(id) ?? {
        revision: '1',
        ...(example && { saveDirectory: folder + '/game/saves' }),
        direct: { executable: folder + '/story.exe', workingDirectory: folder },
        active: example ? translated : null,
        presets: example
          ? [
              ...(missing
                ? [
                    {
                      id: '3abc33c3-c309-42ca-bebb-4cb12a482dcc',
                      label: 'Mountain edition',
                      language: 'English',
                      argumentCount: 0,
                      executable: folder + '/mountain/story.exe',
                    },
                  ]
                : []),
              {
                id: translated,
                label: 'Coastal edition',
                language: 'English',
                patch: 'Harbor 1.4',
                argumentCount,
                ...(missing && { issue: 'The translated game file is missing.' }),
                executable: folder + '/translated/story.exe',
                workingDirectory: folder + '/translated',
              },
            ]
          : [],
        damaged: false,
      }
    );
  }
  return {
    readVisualNovelPresets: async (id) => read(id),
    async editVisualNovelPresets(id, change, revision) {
      const current = read(id);
      if (revision !== current.revision) throw new Error('Reload the current setup.');
      const next = structuredClone(current);
      if (change.action === 'save') {
        const key = change.id ?? crypto.randomUUID();
        const original = next.presets.find((item) => item.id === key);
        const preset = {
          ...original,
          id: key,
          label: change.label,
          argumentCount: change.args?.length ?? original?.argumentCount ?? 0,
        };
        for (const field of ['executable', 'workingDirectory', 'language', 'patch'] as const) {
          const value = change[field];
          if (value === null) delete preset[field];
          else if (value !== undefined) preset[field] = value;
        }
        if (preset.issue && preset.executable) throw new Error(preset.issue);
        delete preset.issue;
        next.presets = [...next.presets.filter((item) => item.id !== key), preset];
        next.active = key;
      } else if (change.action === 'select') next.active = change.id;
      else if (change.action === 'remove') {
        next.presets = next.presets.filter((item) => item.id !== change.id);
        if (next.active === change.id) next.active = null;
      }
      next.revision = String(Number(revision) + 1);
      saved.set(id, next);
      return next;
    },
  };
}
