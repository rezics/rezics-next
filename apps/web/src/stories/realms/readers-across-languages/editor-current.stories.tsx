import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { interfaceRealmId } from '../../../kernel/fake/realm-home-interface';
import {
  latestRealmApp,
  prepareRealmEditor,
  realmSettingsOwnerId,
} from '../../../kernel/fake/realm-home-interface-settings';
import { appCopy } from '../../../community/realm-management/apps-messages';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

function render(scenario: Parameters<typeof prepareRealmEditor>[0]) {
  const prepareFixture = () => {
    const releaseRequests = prepareStoryServerRequests();
    const releaseEditor = prepareRealmEditor(scenario);
    const previous = globalThis.fetch;
    const directory = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (input instanceof Request) {
        const url = new URL(input.url);
        if (url.origin === 'https://auth.example.test' && url.pathname === '/connect/apps') {
          if (url.searchParams.has('app_id')) return Response.json({ apps: [], next: null });
          const after = '00000000-0000-4000-8000-000000000001';
          if (!url.searchParams.has('after')) return Response.json({ apps: [], next: after });
          if (url.searchParams.get('after') === after)
            return Response.json({
              next: null,
              apps: [
                {
                  app_id: latestRealmApp,
                  name: 'Reading circle',
                  organization: null,
                  platform: 'web',
                  homepage: 'https://club.example.test/',
                  privacy: 'https://club.example.test/privacy',
                  support: 'https://club.example.test/help',
                },
              ],
            });
        }
      }
      return previous(input, init);
    }, previous);
    if (scenario === 'apps') globalThis.fetch = directory;
    return () => {
      if (globalThis.fetch === directory) globalThis.fetch = previous;
      releaseEditor();
      releaseRequests();
    };
  };
  const path = `/realms/${interfaceRealmId}/manage?section=${scenario === 'apps' ? 'settings' : 'schedule'}`;
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={realmSettingsOwnerId}
      path={path}
      prepareFixture={prepareFixture}
    />
  );
}
const meta = {
  title: 'Realms/Realm - Readers Across Languages/Compare saved settings',
  id: 'realms-readers-across-languages-compare',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const SparseDirectory: Story = {
  render: render('apps'),
  play: async (context) => {
    await pageReady(context);
    const label = appCopy();
    const view = within(await within(context.canvasElement).findByRole('region', { name: label.title }));
    await userEvent.click(view.getByRole('button', { name: label.browse }));
    await expect(await view.findByRole('link', { name: 'Reading circle' })).toBeVisible();
    await expect(view.queryByRole('button', { name: label.previous })).toBeNull();
    await expect(view.queryByRole('button', { name: label.review })).toBeNull();
  },
};
export const ChangedApps: Story = {
  render: render('apps'),
  play: async (context) => {
    await pageReady(context);
    const label = appCopy();
    const view = within(await within(context.canvasElement).findByRole('region', { name: label.title }));
    await userEvent.click(await view.findByRole('button', { name: label.remove + ' 1' }));
    await userEvent.click(view.getByRole('button', { name: label.review }));
    await userEvent.click(view.getByRole('button', { name: label.confirm }));
    await waitFor(() => expect(view.getByText(latestRealmApp)).toBeVisible());
    await expect(view.getByText(label.none)).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_review() }));
    await expect(view.getByRole('button', { name: label.review })).toBeEnabled();
    await expect(view.getByRole('heading', { name: label.title })).toHaveFocus();
  },
};
async function editSchedule(element: HTMLElement) {
  const view = within(await within(element).findByRole('main'));
  const field = await view.findByLabelText(m.realm_reading_schedule_reading());
  await userEvent.clear(field);
  await userEvent.type(field, 'Read aloud.');
  await userEvent.click(view.getByRole('button', { name: m.realm_reading_schedule_save() }));
  return { view, field };
}
export const ChangedSchedule: Story = {
  render: render('schedule'),
  play: async (context) => {
    await pageReady(context);
    const { view, field } = await editSchedule(context.canvasElement);
    await expect(await view.findByText('A different assignment.')).toBeVisible();
    await expect(field).toHaveValue('Read aloud.');
    await userEvent.click(view.getByRole('button', { name: m.realm_appearance_review() }));
    await expect(view.getByRole('button', { name: m.realm_reading_schedule_save() })).toBeEnabled();
    await expect(view.getByLabelText(m.realm_reading_schedule_reading())).toHaveValue('Read aloud.');
    await expect(view.getByRole('heading', { name: m.realm_reading_schedule_edit() })).toHaveFocus();
  },
};
export const LostReply: Story = {
  render: render('interrupted'),
  play: async (context) => {
    await pageReady(context);
    const { view } = await editSchedule(context.canvasElement);
    await expect(await view.findByText(m.realm_appearance_matches())).toBeVisible();
    await expect(view.getByRole('button', { name: m.realm_reading_schedule_retry() })).toBeEnabled();
    await expect(view.queryByRole('button', { name: m.realm_appearance_review() })).toBeNull();
  },
};
export const AccessEnded: Story = {
  render: render('denied'),
  play: async (context) => {
    await pageReady(context);
    const { view } = await editSchedule(context.canvasElement);
    await expect(await view.findByText(m.access_denied())).toBeVisible();
    await expect(view.queryByLabelText(m.realm_reading_schedule_reading())).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_appearance_review() })).toBeNull();
  },
};
