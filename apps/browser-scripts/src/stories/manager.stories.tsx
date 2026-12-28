import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { ManagerPreview } from './manager-preview';

const meta = {
  title: 'Scripts/Manager',
  component: ManagerPreview,
  tags: ['api-owner'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Scripts manager uses the bundled release files and an in-memory catalogue. Chrome prompts, requests, file selection and handoffs are simulated. Import selects Tides companion. Source is only parsed and displayed.',
      },
    },
  },
} satisfies Meta<typeof ManagerPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Catalogue: Story = {
  args: { visit: 'catalogue' },
  async play({ canvas }) {
    const reading = await canvas.findByRole('link', { name: 'Reading time · rezics.com · 1.1.0' });
    await expect(reading.closest('li')).toHaveTextContent('1.0.0 · Enabled');
    await expect(reading.closest('li')).toHaveTextContent('Update available');
  },
};
export const Release: Story = { name: 'Review a bundled release', args: { visit: 'release' } };
export const Installed: Story = { name: 'Installed with an update', args: { visit: 'installed' } };
export const SameName: Story = {
  name: 'Find a disabled installation and compare releases',
  args: { visit: 'compare' },
  parameters: {
    docs: {
      description: {
        story:
          'Find Reading time by journals.example. Compare archive.example 1.9.0 with 1.10.0, select books.example and check which site would lose access. Cancel or replace while disabled.',
      },
    },
  },
};
export const Upgrade: Story = { name: 'Compare versions and permissions', args: { visit: 'upgrade' } };

export const Denied: Story = {
  name: 'Site access declined',
  args: { visit: 'denied' },
  parameters: {
    docs: {
      description: {
        story: 'The first request for the French site is denied. Try replacing the script again to grant access.',
      },
    },
  },
  async play({ canvas, userEvent }) {
    await userEvent.click(await canvas.findByRole('checkbox', { name: /fr\.wikipedia\.org/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Replace and enable' }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Site access was declined');
    await expect(canvas.getByRole('link', { name: /1\.0\.0 · Installed/ })).toBeVisible();
  },
};

export const Retry: Story = {
  name: 'Two installed scripts could not start',
  args: { visit: 'retry' },
  parameters: {
    docs: {
      description: {
        story:
          'Retry twice. Reading time recovers on the second attempt. Open Book finder to retry the remaining failure.',
      },
    },
  },
};

export const RetryRecovery: Story = {
  tags: ['!dev'],
  args: { visit: 'retry' },
  async play({ canvas, userEvent }) {
    const retry = await canvas.findByRole('button', { name: 'Retry start' });
    await expect(canvas.getByRole('switch', { name: 'Enable this script' })).toBeChecked();
    await userEvent.click(retry);
    await expect(await canvas.findByText(/Retry failed/)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Retry start' }));
    await expect(await canvas.findByText(/Retry succeeded/)).toBeVisible();
    await expect(canvas.getByRole('switch', { name: 'Enable this script' })).toBeChecked();
    await expect(canvas.getByText('1.0.0 · Installed')).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Review update to 1\.1\.0/ })).toBeVisible();
    await expect(canvas.getByRole('checkbox', { name: 'en.wikipedia.org' })).toBeChecked();
    await expect(canvas.queryByRole('button', { name: 'Retry start' })).toBeNull();
    await userEvent.click(canvas.getByRole('link', { name: /Book finder 1\.0\.0/ }));
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Book finder' })).toHaveFocus());
    await expect(canvas.getByRole('button', { name: 'Retry start' })).toBeEnabled();
  },
};

export const SavedAccess: Story = {
  name: 'Site access saved but startup failed',
  args: { visit: 'access' },
  async play({ canvas, userEvent }) {
    await userEvent.click(await canvas.findByRole('checkbox', { name: 'www.gutenberg.org' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save site access' }));
    await expect(await canvas.findByText(/Settings saved, but startup failed/)).toBeVisible();
    await expect(canvas.getByRole('checkbox', { name: 'www.gutenberg.org' })).not.toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: 'en.wikisource.org' })).toBeChecked();
    await expect(canvas.getByRole('button', { name: 'Retry start' })).toBeEnabled();
  },
};
export const Disabled: Story = { name: 'Disabled with site access retained', args: { visit: 'disabled' } };
export const Paused: Story = {
  name: 'Chrome user scripts unavailable',
  args: { visit: 'paused' },
  async play({ canvas }) {
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Allow User Scripts');
    await expect(canvas.getByRole('switch', { name: 'Enable this script' })).toBeChecked();
    await expect(canvas.queryByRole('button', { name: 'Retry start' })).toBeNull();
  },
};
export const Empty: Story = { name: 'No installations yet', args: { visit: 'empty' } };
export const Community: Story = {
  name: 'Community release evidence',
  args: { visit: 'community' },
  async play({ canvas, userEvent }) {
    const search = await canvas.findByRole('textbox', { name: 'Package release name, link or ID' });
    await waitFor(() => expect(search).toBeEnabled());
    await userEvent.type(search, 'Tides');
    await userEvent.click(canvas.getByRole('button', { name: 'Search REZICS' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Review file evidence' }));
    await expect(await canvas.findByRole('heading', { name: /Tides companion/ })).toBeVisible();
  },
};

export const CommunityDirectory: Story = {
  name: 'Beyond eight releases and twelve file locations',
  args: { visit: 'communityDirectory' },
  async play({ canvas, userEvent }) {
    const search = await canvas.findByRole('textbox', { name: 'Package release name, link or ID' });
    await waitFor(() => expect(search).toBeEnabled());
    await userEvent.type(search, 'Tides{Enter}');
    const review = await canvas.findAllByRole('button', { name: /^Review file evidence for / });
    await expect(review).toHaveLength(8);
    await userEvent.click(review[4]!);
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to results' }));
    await expect(canvas.getAllByRole('button', { name: /^Review file evidence for / })[4]).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: 'Next releases' }));
    await expect(await canvas.findByText(/North Pier/)).toBeVisible();
    await userEvent.keyboard('{PageUp}');
    await canvas.findByRole('button', { name: 'Next releases' });
    await userEvent.keyboard('{PageDown}');
    await userEvent.click(await canvas.findByRole('button', { name: /^Review file evidence for .*97e7/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Next locations' }));
    await expect(await canvas.findByText(/mirror-13/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Next locations' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Previous locations' }));
    await expect(await canvas.findByText(/mirror-12/)).toBeVisible();
    await userEvent.clear(search);
    await userEvent.type(search, 'https://rezics.com/en/subjects/6c524b78-97e7-4000-830d-000000001200{Enter}');
    await expect(await canvas.findByRole('button', { name: 'Next locations' })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: 'Back to results' })).toBeNull();
  },
};

export const Editor: Story = { name: 'New script in the editor', args: { visit: 'editor' } };
export const SaveConflict: Story = {
  name: 'Correct a version after a rejected save',
  args: { visit: 'saveConflict' },
  parameters: {
    docs: {
      description: {
        story:
          'Edit the final comment and choose Save and review. Compare the headers, select Edit @version, enter 1.10.1 and save again. Inspect the new version and return to the original.',
      },
    },
  },
};
export const ChangedOriginal: Story = {
  name: 'Check a replaced original before saving',
  args: { visit: 'changedOriginal' },
  parameters: {
    docs: {
      description: {
        story:
          'Edit the final comment. On the first save the preview replaces the original in memory. Reload the catalogue and compare the descriptions before deciding whether to save a new version or discard the draft.',
      },
    },
  },
};
export const Requests: Story = { name: 'Review pending requests', args: { visit: 'requests' } };
export const SDK: Story = { name: 'Offline SDK reference', args: { visit: 'sdk' } };

export const LongRelease: Story = {
  name: 'Long script name and host without a description',
  args: { visit: 'long' },
};
