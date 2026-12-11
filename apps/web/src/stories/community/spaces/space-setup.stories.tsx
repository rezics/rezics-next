import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { SetupCommand } from '../../../community/realm-setup';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import recording from '../../../kernel/recorded/realm.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Community/Realms/Realm Setup Page',
  id: 'pages-community-space-setup',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const NewCommunity: Story = {
  render: () => <PageStory visitor="Signed In" credentialMode="session" path="/realms/new" />,
  play: async (context) => {
    await pageReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const view = within(main);
    await view.findByRole('heading', { level: 1, name: m.realm_setup_create_realm() });
    await expect(await view.findByRole('button', { name: m.realm_setup_create_realm() })).toBeDisabled();
    await expect(view.getByText(m.realm_setup_authority())).toBeVisible();
    await expect(view.getByRole('link', { name: m.realms_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms`,
    );
    await expect(view.getByRole('radio', { name: m.realm_setup_public() })).toBeChecked();
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  },
};

export const NewCommunityRtl: Story = {
  render: () => (
    <div dir="rtl">
      <PageStory visitor="Signed In" credentialMode="session" path="/realms/new" />
    </div>
  ),
  play: NewCommunity.play!,
};

const title = 'Coastal field notes';
const summary = 'Compare travel writing and translations from small island communities.';
const classification = {
  id: recording.realm.contextId,
  kind: 'community',
  labels: { en: 'Travel writing' },
  state: 'active',
  deletedAt: null,
  purgeAfter: null,
};

/** Only Storybook's kernel receives these illustrative reads and the local creation receipt. */
function prepareSetup() {
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input instanceof Request ? input.clone() : input, init);
    const url = new URL(request.url);
    if (url.origin !== storyKernelOrigin) return previous(input, init);
    if (request.method === 'GET' && url.pathname === `/v1/realms/${recording.realm.realmId}`)
      return Response.json({ realm: recording.realm });
    if (request.method === 'POST' && url.pathname === '/v1/viewerActions') {
      const body = (await request.clone().json()) as { resources?: { id: string; type: string }[] };
      const resource = body.resources?.[0];
      if (
        body.resources?.length === 1 &&
        resource?.type === 'community.realm' &&
        resource.id === recording.realm.realmId
      )
        return Response.json({
          resources: [
            { ...resource, viewerActions: [{ action: 'realm:manage', operations: ['realm_address.change'] }] },
          ],
        });
    }
    if (request.method === 'GET' && url.pathname === '/v1/contexts')
      return Response.json({ contexts: [classification], next: null });
    if (request.method === 'GET' && url.pathname === `/v1/contexts/${classification.id}`)
      return Response.json({ context: classification });
    if (request.method === 'POST' && url.pathname === '/v1/realms') {
      const draft = (await request.json()) as Omit<Extract<SetupCommand, { step: 'realm' }>, 'step' | 'key'>;
      if (
        !request.headers.has('idempotency-key') ||
        draft.title !== title ||
        draft.summary !== summary ||
        draft.visibility !== 'protected' ||
        draft.contextId !== classification.id
      )
        return Response.json({ code: 'invalid_request' }, { status: 400 });
      return Response.json({ realm: { ...recording.realm, ...draft, address: null } }, { status: 201 });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
  };
}

export const ProtectedCommunity: Story = {
  name: 'Keep a draft, choose a Context and open the creation receipt',
  tags: ['interaction'],
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/realms/new" prepareFixture={prepareSetup} />
  ),
  play: async (context) => {
    await pageReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const view = within(main);
    const name = await view.findByRole('textbox', { name: m.realm_setup_title() });
    await userEvent.type(name, title);
    await userEvent.type(view.getByRole('textbox', { name: m.realm_setup_summary() }), summary);
    await userEvent.click(view.getByRole('radio', { name: m.realm_setup_protected() }));
    const directory = view.getByRole('link', { name: m.realm_directory_heading() });
    await userEvent.click(directory);
    const body = within(main.ownerDocument.body);
    const dialog = await body.findByRole('alertdialog', { name: m.realm_setup_leave_title() });
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(body.queryByRole('alertdialog')).toBeNull());
    await expect(name).toHaveValue(title);
    await expect(view.getByRole('radio', { name: m.realm_setup_protected() })).toBeChecked();
    const create = view.getByRole('button', { name: m.realm_setup_create_realm() });
    await expect(create).toBeDisabled();
    await userEvent.type(view.getByRole('searchbox', { name: m.realm_setup_context_label() }), 'Travel');
    const choice = await view.findByRole('button', { name: /Travel writing/u });
    choice.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    const heading = await view.findByRole('heading', { name: title, level: 2 });
    await expect(heading).toHaveFocus();
    await expect(view.getByRole('link', { name: m.realm_setup_home() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${recording.realm.realmId}`,
    );
    await expect(view.getByRole('link', { name: m.realm_setup_entry() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/new?realmId=${recording.realm.realmId}`,
    );
    await expect(view.queryByRole('button', { name: m.realm_setup_create_realm() })).toBeNull();
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  },
};

export const AddressOnly: Story = {
  name: 'Existing Realm · address permission only',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/realms/new?realmId=${recording.realm.realmId}`}
      prepareFixture={prepareSetup}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(await view.findByRole('heading', { level: 1, name: m.realm_setup_entry() })).toBeVisible();
    await expect(await view.findByRole('textbox', { name: m.realm_setup_address() })).toHaveValue(
      recording.realm.address,
    );
    await expect(view.getByRole('button', { name: m.realm_setup_save_address() })).toBeDisabled();
    await expect(view.queryByRole('radio')).toBeNull();
    await expect(view.queryByRole('searchbox')).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_setup_save_settings() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_setup_create_realm() })).toBeNull();
    await expect(view.getByText(m.setup_context_hint())).not.toBeVisible();
  },
};
