import type { CreativeTool } from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { LauncherApp } from '../../renderer/main';
import { withDesktop } from '../../renderer/stories/desktop';

const at = '2026-04-12T14:00:00Z';
const applications: CreativeTool[] = [
  { id: 'ink', revision: 'ink', running: false, name: 'Krita', path: '/opt/krita-5.2/bin/krita' },
  {
    id: 'editor',
    revision: 'editor',
    running: true,
    name: 'Code',
    path: '/usr/share/code/code',
    last: { at, outcome: 'opened' },
  },
  {
    id: 'render',
    revision: 'render',
    running: false,
    name: 'Blender',
    path: '/opt/blender-4.3/blender',
    last: { at, outcome: 'closed' },
  },
  { id: 'audio', revision: 'audio', running: false, name: 'Audacity', path: '/usr/bin/audacity' },
  { id: 'capture', revision: 'capture', running: false, name: 'OBS Studio', path: '/usr/bin/obs' },
  {
    id: 'beta',
    revision: 'beta',
    running: false,
    name: 'Blender',
    path: '/home/olivia/Applications/blender-4.5-beta/blender',
  },
  {
    id: 'studio',
    revision: 'studio',
    running: false,
    name: 'ComfyUI Desktop',
    path: '/Studio/Applications/ComfyUI',
    last: { at, outcome: 'changed' },
  },
  {
    id: 'vector',
    revision: 'vector',
    running: false,
    name: 'Inkscape',
    path: '/home/olivia/Applications/Inkscape-1.4.2-x86_64.AppImage',
  },
];

function desktop(outcome?: 'failed' | 'missing' | 'changed' | 'installed', profile: 'empty' | 'returning' = 'empty') {
  return withDesktop(profile, () => {
    let counter = 1;
    let tools: CreativeTool[] =
      outcome === 'installed'
        ? applications
        : outcome
          ? [
              {
                id: 'studio',
                revision: '1',
                name: 'ComfyUI',
                path: outcome === 'changed' ? '/Creative/ComfyUI' : '/Studio/Applications/ComfyUI',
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
async function openWorkspace(name = 'Work') {
  const page = within(document.body);
  await userEvent.click(await page.findByRole('button', { name: 'Switch workspace' }));
  await userEvent.click(await page.findByRole('menuitem', { name }));
  return page;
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
  play: async () => {
    await openWorkspace();
  },
} satisfies Meta<typeof LauncherApp>;
export default meta;
type Story = StoryObj<typeof meta>;
export const InstalledApplications: Story = { beforeEach: desktop('installed') };
export const MixedLibrary: Story = {
  beforeEach: desktop('installed', 'returning'),
  play: async () => {
    await openWorkspace('All');
  },
};
export const AddComfyUI: Story = { beforeEach: desktop() };
export const MovedApplication: Story = { beforeEach: desktop('missing') };
export const FailedStart: Story = { beforeEach: desktop('failed') };
export const UpdatedInPlace: Story = { beforeEach: desktop('changed') };

export const CompareWorkflows: Story = {
  beforeEach: desktop(),
  play: async () => {
    const page = await openWorkspace();
    await userEvent.click(await page.findByRole('button', { name: 'ComfyUI workflows' }));
    const canvas = within(await page.findByRole('dialog', { name: 'ComfyUI workflows' }));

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
