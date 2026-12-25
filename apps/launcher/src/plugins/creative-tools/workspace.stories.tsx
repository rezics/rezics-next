import type { CreativeTool } from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent } from 'storybook/test';
import { LauncherApp } from '../../renderer/main';
import { withDesktop } from '../../renderer/stories/desktop';

function desktop(outcome?: 'failed' | 'missing') {
  return withDesktop('empty', () => {
    const at = '2026-04-12T14:00:00Z';
    let counter = 1;
    let tools: CreativeTool[] = outcome
      ? [
          {
            id: 'studio',
            revision: '1',
            name: 'ComfyUI',
            path: '/Studio/Applications/ComfyUI',
            running: false,
            last: { at, outcome, ...(outcome === 'failed' && { code: 23 }) },
          },
        ]
      : [];
    return {
      listCreativeTools: async () => tools,
      chooseCreativeTool: async () => ({ ticket: 'example', name: 'ComfyUI', path: '/Creative/ComfyUI' }),
      saveCreativeTool: async (_, name, replace) => {
        if (tools.some((tool) => tool.revision !== replace && tool.path === '/Creative/ComfyUI'))
          throw new Error('This application is already in Tools.');
        const previous = tools.find((tool) => tool.revision === replace);
        const revision = String(++counter);
        const next = { id: previous?.id ?? revision, revision, name, path: '/Creative/ComfyUI', running: false };
        tools = [next, ...tools.filter((item) => item !== previous)];
        return next;
      },
      startCreativeTool: async (revision) => {
        const entry = tools.find((tool) => tool.revision === revision)!;
        const next: CreativeTool = {
          ...entry,
          last: entry.last?.outcome === 'missing' ? entry.last : { at, outcome: 'closed' },
        };
        tools = [next, ...tools.filter((item) => item !== entry)];
        return next;
      },
      forgetCreativeTool: async (revision) => {
        tools = tools.filter((tool) => tool.revision !== revision);
      },
    };
  });
}
const meta = {
  title: 'Creative tools/Installed applications',
  component: LauncherApp,
  args: { development: false },
  parameters: {
    docs: {
      description: {
        component:
          'Simulated file choices and process outcomes. The example never opens a picker or runs an application.',
      },
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Tools' }));
    await canvas.findByRole('heading', { name: 'Creative tools' });
  },
} satisfies Meta<typeof LauncherApp>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AddComfyUI: Story = { beforeEach: desktop() };
export const MovedApplication: Story = { beforeEach: desktop('missing') };
export const FailedStart: Story = { beforeEach: desktop('failed') };
