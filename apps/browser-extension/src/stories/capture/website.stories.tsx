import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { Website } from './website';
import { realms } from './fixtures';

const meta = {
  title: 'Website integration/Web clipper',
  component: Website,
  args: { visit: 'passage' },
  render: (args) => <Website key={args.visit} {...args} />,
  argTypes: { visit: { control: false } },
  parameters: {
    docs: {
      description: {
        component:
          'Synthetic pages and public records exercise Connect without visiting Wikipedia, Steam or REZICS. The page and panel share a temporary selection. Try selecting a different sentence, editing a note or picking a template field.',
      },
    },
  },
} satisfies Meta<typeof Website>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WikipediaPassage: Story = { name: 'Clip a Wikipedia passage' };

export const TwoGardens: Story = {
  args: { visit: 'gardens' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose Find passage, then compare Surrounding text with the highlighted sentence. Which garden was saved?',
      },
    },
  },
};

export const SiteTemplate: Story = {
  args: { visit: 'template' },
  parameters: {
    docs: {
      description: {
        story:
          'The saved template captures this article. Import template JSON loads a second template that selects only its lead paragraph.',
      },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('combobox', { name: 'Site template' }));
    await userEvent.click(await body.findByRole('option', { name: /^Coastal geography/ }));
  },
};

export const SteamEditions: Story = {
  name: 'Steam editions',
  args: { visit: 'steam' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Use this page' }));
    await expect(canvas.getByRole('searchbox', { name: 'Subject search' })).toHaveValue('9316512');
    await userEvent.click(canvas.getByRole('button', { name: 'Use title' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Look up' }));
    const game = await canvas.findByRole('link', { name: /Breakwater Studio/ });
    game.scrollIntoView({ block: 'nearest' });
  },
};

export const PublicDiscussion: Story = {
  args: { visit: 'discussion' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText(/^Linked Subject/));
    await userEvent.click(canvas.getByText('Discuss this Subject'));
    await userEvent.click(canvas.getByRole('button', { name: 'Read public discussions' }));
    const passage = await canvas.findByRole('button', { name: 'Find quoted passage' });
    passage.scrollIntoView({ block: 'center' });
  },
};

export const ChooseRealm: Story = {
  name: 'Choose between same-name Realms',
  args: { visit: 'discussion' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText(/^Linked Subject/));
    await userEvent.click(canvas.getByText('Discuss this Subject'));
    const composer = () => canvas.queryByRole('link', { name: 'Open composer' });
    await userEvent.click(canvas.getByRole('button', { name: 'Choose a Realm' }));
    await expect(composer()).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Browse public Realms' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'More public Realms' }));
    const choices = await canvas.findAllByRole('button', { name: /Choose Tide tables/ });
    await expect(choices).toHaveLength(2);
    await expect(choices[1]).not.toHaveAccessibleName(choices[0]!.getAttribute('aria-label')!);
    await userEvent.click(choices[1]!);
    await expect(composer()?.getAttribute('href')).toContain('/publish/' + realms[2]!.id + '/discussion');
  },
};

export const AccessDenied: Story = {
  args: { visit: 'denied' },
  parameters: {
    docs: {
      description: {
        story:
          'The first request for site access was declined. Choose Look up again to allow the request for this example.',
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Use this page' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Look up' }));
    const notice = await canvas.findByText(/^Site access is off/);
    notice.scrollIntoView({ block: 'nearest' });
  },
};

export const ChangedPassage: Story = {
  args: { visit: 'changed' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Find passage' }));
    await canvas.findByText(/passage has changed/);
  },
};

export const MissingSelection: Story = {
  args: { visit: 'missing' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Selected passage / }));
    await canvas.findByText('Select a passage in the page body first.');
  },
};

// Both the game and the geography Subject are named Tides.
export const LinkAndReopen: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Selected passage / }));
    await userEvent.click(await canvas.findByText('Link a Subject'));
    await userEvent.click(canvas.getByRole('button', { name: 'Look up' }));
    await userEvent.click(await canvas.findByRole('button', { name: /Link Tides · Game/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save on device' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Save another copy' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Saved clips' }));
    const search = await canvas.findByRole('searchbox', { name: 'Search saved clips' });
    await userEvent.type(search, 'Breakwater Studio');
    await waitFor(() =>
      expect(canvas.queryByRole('button', { name: /Two ports.*Coastal geography/ })).not.toBeInTheDocument(),
    );
    const entry = await canvas.findByRole('button', { name: /Two ports.*Breakwater Studio/ });
    await waitFor(() => expect(entry).toBeEnabled());
    await userEvent.click(entry);
    await userEvent.click(await canvas.findByText('Linked Subject'));
    await expect(canvas.getByRole('link', { name: 'Open Subject' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/subjects\/019ab702-a446-7000-8000-d0c14ec93c61$/),
    );
  },
};
