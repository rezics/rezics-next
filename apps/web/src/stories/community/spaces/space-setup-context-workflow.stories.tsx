import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo } from 'react';
import { ContextChoiceError } from '../../../community/setup-context-picker';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PageHeading } from '../../../shell/page-heading';
import { PatternStory } from '../../page';
import { RealmSetupForm } from '../../../community/realm-setup-form';
import { ConfiguredRealm } from './space-setup-workflow.stories';

/** Reuses the existing setup boundary; no successful write or invented catalogue is supplied. */
export function ContextSetupReview({
  mode = 'unavailable',
  shell = false,
}: {
  mode?: 'unavailable' | 'denied' | 'loading';
  shell?: boolean;
}) {
  const transport = useMemo(() => {
    const failure = () => {
      if (mode === 'loading') return new Promise<never>(() => {});
      throw new ContextChoiceError(mode);
    };
    return { ...ConfiguredRealm.args!.transport!, contexts: { search: failure, resolve: failure } };
  }, [mode]);
  const content = (
    <article className="mx-auto max-w-5xl space-y-6 text-foreground">
      <PageHeading>{m.realm_setup_heading()}</PageHeading>
      <RealmSetupForm initial={ConfiguredRealm.args!.initial!} transport={transport} />
    </article>
  );
  return (
    <PatternStory visitor="Signed In" path="/realms/new">
      {shell ? <AppShell>{content}</AppShell> : <div className="p-4 sm:p-8">{content}</div>}
    </PatternStory>
  );
}
const meta = {
  title: 'Community/Realms/Realm Setup Context Workflow',
  id: 'patterns-community-space-setup-context',
  component: ContextSetupReview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ContextSetupReview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Unavailable: Story = {
  tags: ['interaction'],
  args: { mode: 'unavailable' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.setup_context_configured()));
    await userEvent.type(await view.findByRole('searchbox', { name: m.realm_setup_context_label() }), 'Reading');
    await view.findAllByText(m.setup_context_unavailable());
    await expect(view.queryByText(m.setup_context_empty())).toBeNull();
    await userEvent.type(view.getByRole('textbox', { name: m.realm_setup_title() }), ' draft');
    await expect(view.getByRole('searchbox', { name: m.realm_setup_context_label() })).toHaveValue('Reading');
  },
};
export const Denied: Story = {
  tags: ['interaction'],
  args: { mode: 'denied' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.setup_context_configured()));
    await view.findByText(m.setup_context_denied());
    await userEvent.type(view.getByRole('textbox', { name: m.realm_setup_title() }), ' draft');
    await expect(view.getByRole('button', { name: m.realm_setup_save_settings() })).toBeEnabled();
    await expect(view.queryByRole('button', { name: m.setup_context_use_current() })).toBeNull();
  },
};
export const Loading: Story = {
  tags: ['interaction'],
  args: { mode: 'loading' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.setup_context_configured()));
    await userEvent.type(await view.findByRole('searchbox', { name: m.realm_setup_context_label() }), 'Reading');
    await view.findByText(m.setup_context_searching());
    await expect(view.queryByText(m.setup_context_empty())).toBeNull();
  },
};
