import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { localLantern } from './local-lantern';
import { localRobot } from './local-robot';

const meta = {
  title: 'Catalogue/Files and Evidence/Local model clips',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const JointBend: Story = {
  name: 'Compare a turn with a joint bend',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=model" />,
  parameters: {
    docs: {
      description: {
        story:
          'The lantern swings its handle without a skin. On the same robot, Turn rotates the whole skeleton through its parent and Bend targets the elbow. Switch clips and scrub to compare the poses.',
      },
    },
  },
  play: async ({ canvasElement, canvas }) => {
    const loaded = { timeout: 15_000 };
    const picker = await canvas.findByLabelText(m.asset_tool_file(), {}, loaded);
    await userEvent.upload(picker, localLantern());
    await expect(await canvas.findByText(m.asset_model_joint_unbound(), {}, loaded)).toBeVisible();

    await userEvent.upload(picker, localRobot());
    await expect(await canvas.findByText(m.asset_model_joint_none(), {}, loaded)).toBeVisible();
    const clips = canvas.getByRole('combobox', { name: m.asset_model_clips() });
    await expect(clips).toHaveTextContent('Turn');
    await userEvent.click(clips);
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Bend/ }));
    await expect(await canvas.findByText(m.asset_model_joint_direct())).toBeVisible();
    await expect(clips).toHaveAccessibleDescription(m.asset_model_joint_direct());

    const time = canvas.getByRole('slider', { name: m.asset_model_time() });
    time.focus();
    await userEvent.keyboard('{ArrowRight>50/}');
    await expect(canvas.getByText('0.50 / 2.00 s')).toBeVisible();
  },
};
