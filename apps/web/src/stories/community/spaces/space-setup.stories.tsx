import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import * as v from 'valibot';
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
    await expect(view.getByRole('combobox', { name: m.realm_policy_mode() })).toHaveTextContent(
      m.realm_policy_preset_public(),
    );
    await expect(view.getByRole('link', { name: m.realms_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms`,
    );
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

const addressCheck = v.object({
  resources: v.strictTuple([v.object({ type: v.literal('community.realm'), id: v.literal(recording.realm.realmId) })]),
});
const creation = v.strictObject({
  title: v.literal(title),
  summary: v.literal(summary),
  visibility: v.literal('protected'),
  discoverability: v.literal('hidden'),
  joinPolicy: v.literal('invite_only'),
  publicDescription: v.literal(''),
  contextId: v.exactOptional(v.literal(classification.id)),
}) satisfies v.GenericSchema<Omit<Extract<SetupCommand, { step: 'realm' }>, 'step' | 'key'>>;

/** Only Storybook's kernel receives these illustrative reads and the local creation receipt. */
const translation = {
  ...classification,
  id: '01a1a000-0000-7000-8000-000000000017',
  labels: { en: 'Travel writing in translation' },
};
function prepareSetup(withCatalogue = true, orphaned = false, settings = false, hidden = false) {
  let lookups = 0;
  let saved = hidden
    ? { ...recording.realm, visibility: 'protected', discoverability: 'hidden', joinPolicy: 'invite_only' }
    : recording.realm;
  const previous = globalThis.fetch;
  async function fetcher(input: RequestInfo | URL, init?: RequestInit) {
    const url = new URL(typeof input === 'object' && 'url' in input ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return previous(input, init);
    const request = new Request(input, init);
    if (request.headers.get('authorization') !== 'Bearer recorded-story-token') return previous(request);
    if (request.method === 'GET' && url.pathname === `/v1/realms/${recording.realm.realmId}`)
      return Response.json({
        realm: {
          ...saved,
          ownershipState: orphaned ? 'orphaned' : 'owned',
          governanceReadOnly: orphaned,
        },
      });
    if (request.method === 'POST' && url.pathname === '/v1/viewerActions') {
      const check = v.safeParse(addressCheck, await request.clone().json());
      if (check.success)
        return Response.json({
          resources: [
            {
              ...check.output.resources[0],
              viewerActions: [
                {
                  action: 'realm:manage',
                  operations: settings
                    ? ['realm.update']
                    : orphaned
                      ? ['realm_address.change', 'realm.update']
                      : ['realm_address.change'],
                },
              ],
            },
          ],
        });
    }
    if (settings && request.method === 'PATCH' && url.pathname === `/v1/realms/${saved.realmId}`) {
      const draft = v.safeParse(v.strictObject({ contextId: v.literal(translation.id) }), await request.json());
      if (!draft.success || !request.headers.has('idempotency-key')) return new Response(null, { status: 400 });
      saved = { ...saved, contextId: translation.id, headRevisionId: '01a1a000-0000-7000-8000-000000000018' };
      return Response.json({ realm: { ...saved, ownershipState: 'owned', governanceReadOnly: false } });
    }
    if (settings && request.method === 'GET' && url.pathname === `/v1/contexts/${translation.id}`)
      return Response.json({ context: translation });
    if (url.pathname.startsWith('/v1/contexts')) lookups++;
    if (request.method === 'GET' && url.pathname === '/v1/contexts')
      return Response.json({ contexts: settings ? [classification, translation] : [classification], next: null });
    if (request.method === 'GET' && url.pathname === `/v1/contexts/${classification.id}`)
      return Response.json({ context: classification });
    if (request.method === 'POST' && url.pathname === '/v1/realms') {
      const draft = v.safeParse(creation, await request.json());
      if (
        !request.headers.has('idempotency-key') ||
        !draft.success ||
        'contextId' in draft.output !== withCatalogue ||
        (!withCatalogue && lookups !== 0)
      )
        return Response.json({ code: 'invalid_request' }, { status: 400 });
      return Response.json(
        { realm: { ...recording.realm, ...draft.output, contextId: draft.output.contextId ?? null, address: null } },
        { status: 201 },
      );
    }
    return previous(request);
  }
  globalThis.fetch = Object.assign(fetcher, { preconnect: previous.preconnect });
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
  };
}

export const DiscussionOnly: Story = {
  name: 'Create a private discussion group without a catalogue',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/realms/new"
      prepareFixture={() => prepareSetup(false)}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const view = within(main);
    await userEvent.type(await view.findByRole('textbox', { name: m.realm_setup_title() }), title);
    await userEvent.type(view.getByRole('textbox', { name: m.realm_setup_summary() }), summary);
    await userEvent.click(view.getByRole('combobox', { name: m.realm_policy_mode() }));
    await userEvent.click(
      await within(main.ownerDocument.body).findByRole('option', { name: m.realm_policy_preset_private() }),
    );
    await userEvent.type(
      view.getByRole('textbox', { name: m.realm_policy_description() }),
      'Do not submit this discarded introduction.',
    );
    await userEvent.click(view.getByRole('combobox', { name: m.realm_policy_mode() }));
    await userEvent.click(
      await within(main.ownerDocument.body).findByRole('option', { name: m.realm_policy_preset_hidden() }),
    );
    await expect(view.getByText(m.realm_setup_protected_membership_hint())).toBeVisible();
    await expect(view.getByText(m.setup_context_optional())).toBeVisible();
    await expect(view.queryByRole('searchbox')).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.realm_setup_create_realm() }));
    await expect(await view.findByRole('heading', { name: title, level: 2 })).toHaveFocus();
    await expect(view.getByText(m.realm_setup_created_protected())).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_members_add_member() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${recording.realm.realmId}/members`,
    );
    await expect(view.getByRole('link', { name: m.realm_setup_entry() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${recording.realm.realmId}/manage?section=settings`,
    );
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  },
};

export const ProtectedCommunity: Story = {
  name: 'Keep a draft, choose a Context and open the creation receipt',
  tags: ['interaction'],
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/realms/new" prepareFixture={() => prepareSetup()} />
  ),
  play: async (context) => {
    await pageReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const view = within(main);
    const name = await view.findByRole('textbox', { name: m.realm_setup_title() });
    await userEvent.type(name, title);
    await userEvent.type(view.getByRole('textbox', { name: m.realm_setup_summary() }), summary);
    await userEvent.click(view.getByRole('combobox', { name: m.realm_policy_mode() }));
    await userEvent.click(
      await within(main.ownerDocument.body).findByRole('option', { name: m.realm_policy_preset_hidden() }),
    );
    const directory = view.getByRole('link', { name: m.realm_directory_heading() });
    await userEvent.click(directory);
    const body = within(main.ownerDocument.body);
    const dialog = await body.findByRole('alertdialog', { name: m.realm_setup_leave_title() });
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(body.queryByRole('alertdialog')).toBeNull());
    await expect(name).toHaveValue(title);
    await expect(view.getByRole('combobox', { name: m.realm_policy_mode() })).toHaveTextContent(
      m.realm_policy_preset_hidden(),
    );
    const create = view.getByRole('button', { name: m.realm_setup_create_realm() });
    await expect(create).toBeEnabled();
    await userEvent.click(view.getByText(m.setup_context_optional()));
    await userEvent.type(await view.findByRole('searchbox', { name: m.realm_setup_context_label() }), 'Travel');
    await userEvent.keyboard('{Enter}');
    const choice = await view.findByRole('button', { name: /Travel writing/u });
    await expect(view.queryByRole('alert')).toBeNull();
    choice.focus();
    await userEvent.keyboard('{Enter}');
    await view.findByText(m.setup_context_selected());
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    const heading = await view.findByRole('heading', { name: title, level: 2 });
    await expect(heading).toHaveFocus();
    await expect(view.getByRole('link', { name: title })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${recording.realm.realmId}`,
    );
    await expect(view.getByText(m.realm_setup_created_protected())).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_members_add_member() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${recording.realm.realmId}/members`,
    );
    await expect(view.getByRole('link', { name: m.realm_setup_entry() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${recording.realm.realmId}/manage?section=settings`,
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
      prepareFixture={() => prepareSetup()}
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
    await expect(view.queryByRole('combobox', { name: m.realm_policy_mode() })).toBeNull();
    await expect(view.queryByRole('searchbox')).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_setup_save_settings() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_setup_create_realm() })).toBeNull();
  },
};

export const OrphanedBookmark: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/realms/new?realmId=${recording.realm.realmId}`}
      prepareFixture={() => prepareSetup(true, true)}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const readOnly = async () => {
      await expect(await view.findByText(m.realm_claim_orphaned())).toBeVisible();
      await expect(view.queryByRole('textbox')).toBeNull();
      await expect(view.queryByRole('button', { name: m.realm_setup_save_settings() })).toBeNull();
      await expect(view.queryByRole('button', { name: m.realm_setup_save_address() })).toBeNull();
    };
    await readOnly();
    const refresh = view.getByRole('button', { name: m.realm_setup_refresh() });
    await userEvent.click(refresh);
    await waitFor(() => expect(refresh).toBeEnabled());
    await readOnly();
  },
};

export const ChangeCatalogue: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/realms/new?realmId=${recording.realm.realmId}`}
      prepareFixture={() => prepareSetup(true, false, true)}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await userEvent.click(await view.findByText(m.setup_context_configured()));
    await userEvent.type(await view.findByRole('searchbox', { name: m.realm_setup_context_label() }), 'Travel');
    await userEvent.click(await view.findByRole('button', { name: /Travel writing in translation/u }));
    await view.findByText(m.setup_context_changed());
    await expect(await view.findByText(translation.labels.en)).toBeVisible();
    await expect(await view.findByText(classification.labels.en)).toBeVisible();
    await expect(view.getByRole('button', { name: m.realm_setup_save_settings() })).toBeEnabled();
  },
};

export const ListedPrivate: Story = {
  name: 'Private Realm with a searchable introduction',
  render: () => <PageStory visitor="Signed In" credentialMode="session" path="/realms/new" />,
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.type(await view.findByRole('textbox', { name: m.realm_setup_title() }), title);
    await userEvent.type(view.getByRole('textbox', { name: m.realm_setup_summary() }), summary);
    await userEvent.click(view.getByRole('combobox', { name: m.realm_policy_mode() }));
    await userEvent.click(
      await within(context.canvasElement.ownerDocument.body).findByRole('option', {
        name: m.realm_policy_preset_private(),
      }),
    );
    const description = view.getByRole('textbox', { name: m.realm_policy_description() });
    await expect(description).toHaveValue('');
    await userEvent.type(description, 'Translators and readers welcome.');
    await expect(view.getByRole('button', { name: m.realm_setup_create_realm() })).toBeEnabled();
  },
};

export const PublishingHistory: Story = {
  name: 'Opening private discussions to everyone',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/realms/new?realmId=${recording.realm.realmId}`}
      prepareFixture={() => prepareSetup(true, false, true, true)}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByRole('combobox', { name: m.realm_policy_mode() }));
    await userEvent.click(
      await within(context.canvasElement.ownerDocument.body).findByRole('option', {
        name: m.realm_policy_preset_reviewed(),
      }),
    );
    await expect(view.getByText(m.realm_policy_expire())).toBeVisible();
    const checkbox = view.getByRole('checkbox', { name: m.realm_policy_confirm_history() });
    const save = view.getByRole('button', { name: m.realm_setup_save_settings() });
    await expect(save).toBeDisabled();
    await userEvent.click(checkbox);
    await expect(save).toBeEnabled();
    await userEvent.type(view.getByRole('textbox', { name: m.realm_setup_title() }), '!');
    await expect(checkbox).not.toBeChecked();
    await expect(save).toBeDisabled();
  },
};
