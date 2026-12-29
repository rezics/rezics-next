import { WindowSession } from './session';
import { WorkspacePanel } from '../../../browser/src/workspace/WorkspacePanel';
import { ReaderDrafts } from '../../../browser/src/workspace/ReaderDrafts';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { useEffect, useState } from 'react';
import { Workspace } from '../../../browser/src/workspace/Workspace';
import { useLibrary } from '../../../browser/src/workspace/library';
import { reviseReadingList, windowFixture } from './window-fixture';
import css from '../../../browser/src/workspace/style.css?inline';
import { useRecord } from './record';

// Storybook can dispose before React detaches the tab and storage listeners.
// Keep their window alive until those cleanups finish, even on an immediate remount.
let restore: (() => void) | undefined;
function WindowPreview({
  retryFirstOpen = false,
  selection = false,
  desk = false,
  panel = false,
  busy = false,
  restarted = false,
  access,
}: {
  retryFirstOpen?: boolean;
  selection?: boolean;
  desk?: boolean;
  panel?: boolean;
  busy?: boolean;
  restarted?: boolean;
  access?: 'review' | 'retry';
}) {
  const record = useRecord();
  const [active, activate] = useState<number>();
  const session = desk && !panel;
  useEffect(() => {
    restore?.();
    const close = windowFixture(retryFirstOpen, record, selection, access, desk, {
      panel,
      busy,
      restarted,
      activate: session ? activate : undefined,
    });
    restore = close;
    return () =>
      queueMicrotask(() => {
        if (restore !== close) return;
        close();
        restore = undefined;
      });
  }, [record, retryFirstOpen, selection, access, desk, panel, busy, restarted, session]);
  const { library, error } = useLibrary();
  if (!library) return error;
  const space = library.spaces.find((s) => s.id === library.current)!;
  const workspace = (
    <ReaderDrafts spaces={library.spaces}>
      <Workspace space={space} spaces={library.spaces} />
    </ReaderDrafts>
  );
  return (
    <div className="bg-background text-sm text-foreground">
      <style>{css}</style>
      {panel ? (
        <div className="demo-side-panel">
          <WorkspacePanel space={space} spaces={library.spaces} />
        </div>
      ) : session ? (
        <WindowSession space={space} spaces={library.spaces} active={active} home={() => activate(undefined)}>
          {workspace}
        </WindowSession>
      ) : (
        workspace
      )}
    </div>
  );
}

const meta = {
  title: 'Workspace/New tab',
  tags: ['api-owner'],
  component: WindowPreview,
  argTypes: {
    restarted: { control: false },
    panel: { control: false },
    busy: { control: false },
    desk: { control: false },
    retryFirstOpen: { control: false },
    selection: { control: false },
  },
  parameters: {
    docs: {
      description: {
        component:
          'The installed Workspace with an in-memory browser window. Open Passwords or search for verification codes. Returning to a destination reuses its tab. Preview actions never open a website or unlock a vault.',
      },
    },
  },
} satisfies Meta<typeof WindowPreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ResearchDesk: Story = {
  args: { desk: true },
  parameters: {
    docs: {
      description: {
        story:
          'Organize fieldwork, compare open pages and return to a saved layout. The browser window, files, and servers are simulated.',
      },
    },
  },
};
export const ReturnToDraft: Story = {
  args: { desk: true },
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Review field notes/ }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: 'Open 1 tab' }));
    const note = () => canvas.findByRole('textbox', { name: 'Note' });
    const draft = 'Check the 46 birds at North Pier.';
    await userEvent.clear(await note());
    await userEvent.type(await note(), draft);
    await userEvent.click(canvas.getByRole('button', { name: 'Workspace' }));
    const change = async (current: string, target: string) => {
      await userEvent.click(await canvas.findByRole('button', { name: current }));
      const picker = within(await body.findByRole('dialog', { name: 'Workspaces' }));
      await userEvent.click(await picker.findByRole('button', { name: target }));
    };
    await change('Coastal archive', 'Personal');
    await canvas.findByText('Studio mail');
    await change('Personal', 'Coastal archive');
    await userEvent.click(await canvas.findByRole('button', { name: /^Review field notes/ }));
    const review = within(await body.findByRole('dialog', { name: 'Open layout' }));
    await expect(review.getByRole('button', { name: 'Open tabs' })).toBeDisabled();
    await userEvent.click(review.getByRole('button', { name: 'Switch to tab 5' }));
    await expect(await note()).toHaveValue(draft);
  },
};

export const AfterRestart: Story = {
  args: { desk: true, restarted: true },
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Recording session/ }));
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Open layout' });
  },
};
export const SidePanel: Story = {
  args: { desk: true, panel: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Tabs & links' }));
    await canvas.findByText('Field journal.md');
  },
};
export const FirstReadingPage: Story = {
  args: { panel: true, restarted: true },
  parameters: {
    docs: {
      description: {
        story:
          'Start a question with no open pages. Open Reading list under Tabs & links, then return to Ask REZICS and choose the loaded page. The window simulates opening the link and declines site access.',
      },
    },
  },
};
export const HundredTabs: Story = {
  args: { desk: true, busy: true },
  parameters: {
    docs: {
      description: {
        story:
          'Show all 100 tabs. Filter for Bridge count and open tab 95. Return to the workspace and find the same tab under Recent. The two pages differ only by a private query omitted from the list.',
      },
    },
  },
};
export const PersonalWindow: Story = {};
export const ReturnToPasswords: Story = {
  play: async ({ canvas, userEvent }) => {
    const passwords = await canvas.findByRole('button', { name: 'Vault passwords' });
    await userEvent.click(passwords);
    await canvas.findByText('REZICS Vault');
    await userEvent.click(canvas.getByRole('button', { name: 'Find in workspace' }));
    await userEvent.keyboard('password manager{Enter}');
    await canvas.findByText(/Returned to REZICS Vault/);
    await expect(canvas.getAllByText('REZICS Vault')).toHaveLength(1);
  },
};
export const RetryVault: Story = {
  args: { retryFirstOpen: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Vault passwords' }));
    await canvas.findByText('Vault could not open. Try again.');
  },
};

export const ChangedInAnotherTab: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Edit Reading list/ }));
    const body = within(canvasElement.ownerDocument.body);
    const form = within(await body.findByRole('dialog'));
    const name = form.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Summer picks');
    await reviseReadingList?.();
    await form.findByText('Winter catalogue');
    await expect(name).toHaveValue('Summer picks');
    await expect(form.getByRole('button', { name: 'Save a copy' })).toBeEnabled();
  },
};

export const SaveTabs: Story = {
  args: { selection: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Save tabs' }));
    const review = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(await review.findByRole('button', { name: 'Select all' }));
    await expect(review.getAllByRole('checkbox')).toHaveLength(2);
    await expect(review.getByRole('button', { name: 'Save links (2)' })).toBeEnabled();
    await expect(review.queryByText(/visit=|#weekend|chrome:|books.example.invalid/)).toBeNull();
  },
};

export const RetryOpeningSites: Story = {
  args: { selection: true, retryFirstOpen: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Open sites' }));
    const review = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(await review.findByRole('button', { name: 'Select all' }));
    await userEvent.click(await review.findByRole('button', { name: 'Open tabs (2)' }));
    await expect(await review.findByText(/Some tabs could not open/)).toBeVisible();
    await expect(review.getAllByRole('checkbox')).toHaveLength(1);
    await expect(review.getByRole('button', { name: 'Open tabs (1)' })).toBeEnabled();
  },
};

export const SiteAccess: Story = {
  args: { access: 'review' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Agents' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Site access · 3' }));
  },
};
export const RetryRevocation: Story = {
  args: { access: 'retry' },
  play: async (context) => {
    await SiteAccess.play!(context);
    const dialog = within(
      await within(context.canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Site access' }),
    );
    await context.userEvent.click(await dialog.findByRole('checkbox', { name: 'https://books.example.invalid' }));
    await context.userEvent.click(dialog.getByRole('checkbox', { name: 'https://archive.harbor.example.invalid' }));
    await context.userEvent.click(dialog.getByRole('button', { name: 'Revoke (2)' }));
    await dialog.findByRole('alert');
    await expect(dialog.getByRole('button', { name: 'Revoke (1)' })).toBeEnabled();
  },
};

export const AndroidSiteReview: Story = {
  name: 'Android · Review a local model request',
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Agents' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Find models' }));
    const review = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Review site access' }),
    );
    await expect(review.getByText('http://127.0.0.1')).toBeVisible();
  },
};
