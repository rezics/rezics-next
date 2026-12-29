import { expect, test } from 'bun:test';
import type { VisualNovelPresetsApi, VisualNovelPresetChange, VisualNovelPresets } from '@rezics/launcher-contract';
import { act } from 'react';
import { withDesktop } from '../../renderer/desktop-test';

const direct = { executable: 'D:\\VN\\Story.exe', workingDirectory: 'D:\\VN' };
const instance = { id: 'game-story', kind: 'visual-novel' as const, name: 'Story' };

test('review paths and argument counts, cancel without writes, save, and return to direct launch', () =>
  withDesktop(async ({ root, click, input, button, text, window }) => {
    const { LaunchPresetContext, VisualNovelPresetsPanel, useVisualNovelLaunch } = await import('./presets');
    const writes: VisualNovelPresetChange[] = [];
    const patch = 'D:\\VN\\Patch\\Story EN.exe';
    const work = 'D:\\VN\\Patch';
    let current: VisualNovelPresets = { direct, presets: [], active: null, revision: 'first', damaged: false };
    const api: VisualNovelPresetsApi & { pickPath: (field: string) => Promise<string> } = {
      async pickPath(field) {
        return field === 'executable' ? patch : work;
      },
      async readVisualNovelPresets() {
        return current;
      },
      async editVisualNovelPresets(id, change, revision) {
        expect(id).toBe(instance.id);
        expect(revision).toBe(current.revision);
        writes.push(change);
        if (change.action === 'save')
          current = {
            ...current,
            revision: 'second',
            active: 'p',
            presets: [
              {
                id: 'p',
                label: change.label,
                executable: patch,
                workingDirectory: work,
                argumentCount: change.args?.length ?? 0,
              },
            ],
          };
        if (change.action === 'select') current = { ...current, active: change.id };
        return current;
      },
    };
    function Panel({ running }: { running: boolean }) {
      const launchPresets = useVisualNovelLaunch(api, instance);
      return (
        <LaunchPresetContext value={launchPresets}>
          <VisualNovelPresetsPanel api={api} instance={instance} running={running} />
        </LaunchPresetContext>
      );
    }
    const render = (running: boolean) => act(async () => root.render(<Panel running={running} />));
    await render(true);
    expect(button('New preset')?.disabled).toBeTrue();
    await render(false);
    await click('New preset');
    await input('presetName', 'Translation');
    await click('Choose alternate game executable');
    await click('Choose working folder');
    const field = window.document.querySelector('textarea');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(field, '--route\nHidden value & spaces\n');
      field!.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await click('Review preset');
    expect(writes).toHaveLength(0);
    expect(text()).toContain(patch);
    expect(text()).toContain(work);
    expect(text()).toContain('2 private');
    expect(text()).not.toContain('Hidden value');
    await click('Save and use');
    expect(writes[0]).toEqual({
      action: 'save',
      label: 'Translation',
      executable: patch,
      workingDirectory: work,
      args: ['--route', 'Hidden value & spaces'],
    });
    await click('Edit');
    expect(window.document.querySelector('textarea')).toBeNull();
    await click('Replace arguments');
    expect(window.document.querySelector('textarea')?.textContent).toBe('');
    await click('Discard changes');
    await click('Remove');
    await click('Cancel');
    expect(writes).toHaveLength(1);
    await click('Switch to direct');
    expect(text()).toContain(direct.executable);
    await click('Use direct launch');
    expect(writes[1]).toEqual({ action: 'select', id: null });
    expect(button('Switch to direct')).toBeUndefined();
    expect(button('Select preset')).toBeDefined();
  }));
