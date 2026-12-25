import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PageStory } from '../../page';
import { managementNavigation } from '../../support/realm-management';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { appearanceRecording, available, appearancePath, appearanceRealmId } from '../../../kernel/fake/community';
import { rulesLink } from './presentation/fixtures';
import { m } from '../../../paraglide/messages.js';

const editor = `/realms/${appearanceRealmId}/manage?section=appearance`;
const meta = {
  title: 'Realms/Appearance/Manage Appearance',
  id: 'pages-community-realm-appearance',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Management: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={editor} prepareFixture={prepareBannerChange} />
  ),
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    await expect(
      await within(main).findByRole('heading', { level: 1, name: m.realm_appearance_heading() }),
    ).toBeVisible();
    await expect(await within(main).findByRole('group', { name: m.realm_appearance_banner() })).toBeVisible();
  },
};

/** Keep the selection when switching sections. Reading the attached rules after cancelling must not start an edit. */
export const ManagementInteractions: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={editor} prepareFixture={prepareStoryServerRequests} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = await canvas.findByRole('main');
    await expect(canvas.getAllByRole('main')).toHaveLength(1);
    const page = within(main);
    await expect(page.queryByText(m.realm_claim_owned())).toBeNull();
    const appearance = within(await page.findByRole('region', { name: m.realm_appearance_heading() }));
    await expect(
      appearance.getByText('A thoughtful reading room', { selector: '[data-rules-preview-state] > p' }),
    ).toBeVisible();

    const selectRules = appearance.getByRole('button', { name: m.realm_appearance_select_rules() });
    selectRules.focus();
    await userEvent.keyboard('{Enter}');
    await appearance.findByRole('textbox', { name: m.realm_appearance_rules_link() });
    const nav = await managementNavigation(canvasElement);
    await userEvent.click(nav.getByRole('link', { name: m.realm_view_settings() }));
    await page.findByRole('heading', { level: 1, name: m.realm_view_settings() });
    await expect(page.queryByRole('region', { name: m.realm_appearance_heading() })).toBeNull();
    await userEvent.click(page.getByRole('link', { name: m.realm_appearance_heading() }));
    await page.findByRole('region', { name: m.realm_appearance_heading() });
    await expect(appearance.getByRole('textbox', { name: m.realm_appearance_rules_link() })).toBeVisible();
    await userEvent.click(appearance.getByRole('button', { name: m.editor_cancel() }));
    await expect(appearance.queryByRole('textbox', { name: m.realm_appearance_rules_link() })).toBeNull();

    await userEvent.click(appearance.getAllByRole('button', { name: m.realm_appearance_clear() })[0]!);
    const confirmation = within(appearance.getByRole('group', { name: m.realm_appearance_clear_confirm() }));
    await userEvent.click(confirmation.getByRole('button', { name: m.editor_cancel() }));
    await expect(appearance.queryByRole('group', { name: m.realm_appearance_clear_confirm() })).toBeNull();

    await expect(appearance.queryByRole('button', { name: m.realm_appearance_save() })).toBeNull();
    const read = await appearance.findByText(m.realm_rules_authoring_read(), { selector: 'summary' });
    await userEvent.click(read);
    await expect(appearance.getByText(m.realm_rules_authoring_author())).toBeVisible();
    await expect(appearance.getByText(m.realm_rules_authoring_blocked())).toBeVisible();
    await expect(appearance.queryByRole('button', { name: m.realm_appearance_save() })).toBeNull();
  },
};

export const SignedOutManagement: Story = {
  name: 'Signed-out readers can open the rules without management tools',
  render: () => <PageStory visitor="Signed Out" path={appearancePath} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await main.findByRole('link', { name: m.board_community_rules() }));
    await expect(await main.findByRole('link', { name: m.board_community_rules_revision() })).toHaveAttribute(
      'href',
      expect.stringContaining(rulesLink),
    );
    await expect(main.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
  },
};

/** Only clearing this recorded banner can be confirmed. No rules command is accepted. */
function prepareBannerChange() {
  const release = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  const path = '/v1/realms/' + appearanceRealmId;
  let current = available;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== storyKernelOrigin || !url.pathname.startsWith(path)) return previous(input, init);
    const request = new Request(input, init);
    if (!request.headers.has('authorization')) return previous(request);
    if (request.method === 'PATCH' && url.pathname === path) {
      const { presentation } = await request.json();
      if (
        request.headers.get('if-match') !== JSON.stringify(current.head) ||
        !request.headers.has('idempotency-key') ||
        presentation.bannerMediaId !== null ||
        presentation.avatarMediaId !== available.presentation.avatarMediaId ||
        presentation.rules?.postId !== available.presentation.rules?.postId ||
        presentation.rules?.revisionId !== available.presentation.rules?.revisionId
      ) {
        return Response.json({ code: 'conflict' }, { status: 409 });
      }
      current = {
        ...available,
        head: '01a1a100-0000-7000-8000-000000000127',
        presentation,
        banner: { state: 'none', value: null },
      };
    }
    if (request.method === 'GET' || (request.method === 'PATCH' && url.pathname === path)) {
      const result = await appearanceRecording(new Request(url, { headers: request.headers }), current);
      if (result) {
        const { status, ...body } = result;
        return status === 204 ? new Response(null, { status }) : Response.json(body, { status });
      }
    }
    return previous(request);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    release();
  };
}

export const BannerWithoutWriting: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={editor} prepareFixture={prepareBannerChange} />
  ),
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await main.findByText(m.realm_rules_authoring_blocked());
    await expect(main.queryByRole('button', { name: m.realm_rules_authoring_create() })).toBeNull();
    const banner = within(main.getByRole('group', { name: m.realm_appearance_banner() }));
    await userEvent.click(banner.getByRole('button', { name: m.realm_appearance_clear() }));
    const confirm = within(await main.findByRole('group', { name: m.realm_appearance_clear_confirm() }));
    await userEvent.click(confirm.getByRole('button', { name: m.realm_appearance_clear() }));
    await userEvent.click(main.getByRole('button', { name: m.realm_appearance_save() }));
    await expect(await main.findByText(m.realm_appearance_saved())).toBeVisible();
    await expect(
      main.getByText('A thoughtful reading room', { selector: '[data-rules-preview-state] > p' }),
    ).toBeVisible();
    await userEvent.click(main.getByRole('link', { name: m.rw_realm_view() }));
    const member = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await member.findByRole('link', { name: m.board_community_rules() }));
    await expect(await member.findByRole('link', { name: m.board_community_rules_revision() })).toHaveAttribute(
      'href',
      expect.stringContaining(rulesLink),
    );
  },
};
