import type { CreativeTool } from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import { LauncherApp } from '../../renderer/main';
import { withDesktop } from '../../renderer/stories/desktop';

function desktop(outcome?: 'failed' | 'missing' | 'closed') {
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
          'Application choices and launches are simulated. Workflow inspection also accepts your own local JSON and PNG files.',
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

export const CompareWorkflows: Story = {
  beforeEach: desktop('closed'),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Tools' }));
    await canvas.findByRole('heading', { name: 'ComfyUI workflows' });

    const workflow = {
      nodes: [
        { type: 'UNETLoader', widgets_values: ['north-shore.safetensors'] },
        { type: 'LoraLoader', widgets_values: ['ink/light-rain.safetensors', 0.75, 1] },
        { type: 'DualCLIPLoader', widgets_values: ['clip-l.safetensors', 't5-base.safetensors'] },
        { type: 'VAELoader', widgets_values: ['watercolour.vae.safetensors'] },
      ],
    };
    const json = new File([JSON.stringify(workflow)], 'Winter harbour.json', { type: 'application/json' });
    const other = new File([JSON.stringify({ nodes: [workflow.nodes[0], workflow.nodes[3]] })], 'Coastal light.json', {
      type: 'application/json',
    });
    await userEvent.upload(canvas.getByLabelText('Workflow JSON or PNG'), [json, other]);
    await canvas.findByRole('button', { name: /Winter harbour.json.*5 references/ });
    const files = [
      'unet/north-shore.safetensors',
      'loras/light-rain.safetensors',
      'clip/clip-l.safetensors',
      'vae/watercolour.vae.safetensors',
    ].map((path) => {
      const f = new File([''], path.slice(path.lastIndexOf('/') + 1));
      return Object.defineProperty(f, 'webkitRelativePath', { value: 'models/' + path });
    });
    await userEvent.upload(canvas.getByLabelText('Models folder'), files);
    await userEvent.click(await canvas.findByRole('button', { name: /Coastal light.json.*2 of 2 found/ }));
    await expect(canvas.queryByText('Not found here')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: /Winter harbour.json.*3 of 5 found/ }));
    await expect(canvas.getByText('Not found here')).toBeVisible();
  },
};
