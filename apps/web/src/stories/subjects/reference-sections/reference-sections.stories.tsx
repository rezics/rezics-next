import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
  BookLiteraryContext as BookExample,
  GameMediaAndRequirements as GameExample,
  ScreenProductionDetails as ScreenExample,
  SoftwareInstallationAndPermissions as SoftwareExample,
} from './sections';

const meta = {
  title: 'Subjects/Reference Sections/Detail Examples',
  id: 'subjects-reference-detail-sections',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const BookLiteraryContext: Story = {
  render: () => <BookExample />,
  play: async ({ canvas }) => {
    const awards = canvas.getByRole('region', { name: 'Literary awards' });
    await expect(within(awards).getByText('Winner, debut fiction')).toBeVisible();
    await expect(within(awards).getByText('Shortlisted, historical fiction')).toBeVisible();
    await expect(canvas.getByRole('region', { name: 'Story setting' })).toBeVisible();
  },
};

export const ScreenProductionDetails: Story = {
  render: () => <ScreenExample />,
  play: async ({ canvas, userEvent }) => {
    const gallery = within(canvas.getByRole('group', { name: 'Gallery controls' }));
    const initialStill = gallery.getByRole('button', { name: 'Archive still', pressed: true });
    await userEvent.click(gallery.getByRole('button', { name: 'North Sill still', pressed: false }));
    await expect(canvas.getByRole('img', { name: /tide station seen from/ })).toBeVisible();
    const teaser = gallery.getByRole('link', { name: /Teaser example on YouTube/ });
    await expect(teaser).toHaveAttribute('href', 'https://www.youtube.com/watch?v=HOfdboHvshg');
    await expect(teaser).toHaveAttribute('target', '_blank');
    await userEvent.click(initialStill);
    await expect(initialStill).toHaveAttribute('aria-pressed', 'true');

    const specs = canvas.getByText('Technical specifications');
    await expect(canvas.getByText('1.66:1')).not.toBeVisible();
    await userEvent.click(specs);
    await waitFor(() => expect(canvas.getByText('1.66:1')).toBeVisible());
    await userEvent.click(specs);

    const ending = canvas.getByText('Reveal ending trivia');
    const spoiler = canvas.getByText(/tide sheet in the final shot/);
    await expect(spoiler).not.toBeVisible();
    await userEvent.click(ending);
    await waitFor(() => expect(spoiler).toBeVisible());
    await userEvent.click(ending);
    await expect(spoiler).not.toBeVisible();
  },
};

export const GameMediaAndRequirements: Story = {
  render: () => <GameExample />,
  play: async ({ canvas, userEvent }) => {
    const gallery = within(canvas.getByRole('group', { name: 'Gallery controls' }));
    const screenshot = gallery.getByRole('button', { name: 'Lantern room screenshot' });
    const trailer = gallery.getByRole('link', { name: /Trailer example on YouTube/ });
    await expect(trailer).toHaveAttribute('href', 'https://www.youtube.com/watch?v=H1Lo7PlTGBk');
    await expect(trailer).toHaveAttribute('target', '_blank');
    await expect(screenshot).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(gallery.getByRole('button', { name: 'Key art', pressed: false }));
    await expect(canvas.getByRole('img', { name: /lighthouse casts an amber beam/ })).toBeVisible();
    await userEvent.click(screenshot);
    await expect(screenshot).toHaveAttribute('aria-pressed', 'true');
    const requirements = within(canvas.getByRole('region', { name: 'System requirements' }));
    await expect(requirements.getByRole('heading', { name: 'Minimum' })).toBeVisible();
    await expect(requirements.getByRole('heading', { name: 'Recommended' })).toBeVisible();
  },
};

export const SoftwareInstallationAndPermissions: Story = {
  render: () => <SoftwareExample />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const gallery = within(canvas.getByRole('group', { name: 'Gallery controls' }));
    const sources = gallery.getByRole('button', { name: 'Sources screenshot', pressed: false });
    await userEvent.click(sources);
    await expect(sources).toHaveAttribute('aria-pressed', 'true');

    const enlarge = canvas.getByRole('button', { name: 'Enlarge sources screenshot' });
    await userEvent.click(enlarge);
    const document = within(canvasElement.ownerDocument.body);
    const dialog = await document.findByRole('dialog', { name: 'Sources screenshot' });
    await waitFor(() =>
      expect(within(dialog).getByRole('img', { name: /Framecast source configuration/ })).toBeVisible(),
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(enlarge).toHaveFocus();
    await userEvent.click(gallery.getByRole('button', { name: 'Workspace screenshot', pressed: false }));
    await expect(sources).toHaveAttribute('aria-pressed', 'false');

    const install = canvas.getByText('Manual installation');
    const command = canvas.getByText(/flatpak install --user/);
    await expect(command).not.toBeVisible();
    await userEvent.click(install);
    await waitFor(() => expect(command).toBeVisible());
    await userEvent.click(install);

    const permissions = canvas.getByText('View package permissions');
    const capture = canvas.getByText('Screen and microphone');
    await expect(capture).not.toBeVisible();
    await userEvent.click(permissions);
    await waitFor(() => expect(capture).toBeVisible());
    await userEvent.click(permissions);

    const changes = canvas.getByText('Changes in 2.4.0');
    await userEvent.click(changes);
    await waitFor(() => expect(canvas.getByText(/Recordings now resume/)).toBeVisible());
    await userEvent.click(changes);
  },
};
