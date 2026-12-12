import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

type Access = 'operator' | 'limited' | 'denied' | 'revoked';
const longGroup = 'catalogue_contribution_review_and_publication_notifications';
const groups = [longGroup, 'collections', 'personal_library', 'reading_progress', 'search'];

// Exercise the installed route, session and eligibility owners with synthetic kernel replies.
function install(access: Access) {
  const release = prepareStoryServerRequests();
  const fallback = globalThis.fetch;
  let managementReads = 0;
  let open = true;
  const operator = access === 'operator';
  const denied = () => Response.json({ code: 'forbidden' }, { status: 403 });
  const fetcher = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return fallback(input, init);
    switch (url.pathname) {
      case '/v1/me/moderation-directory':
        return operator
          ? Response.json({
              state: 'ready',
              source: 'community-review',
              validUntil: new Date(Date.now() + 60_000).toISOString(),
              items: [
                {
                  scope: { kind: 'publication', id: 'river-atlas-board' },
                  parent: { id: 'river-atlas', label: 'River Atlas' },
                  label: 'Reader discussions',
                  viewer: { open: 'permitted' },
                  queues: ['reports', 'appeals', 'resolved'],
                },
              ],
              next: null,
            })
          : denied();
      case '/v1/catalogue/reports':
        return operator ? Response.json({ reports: [], next: null }) : denied();
      case '/v1/verification-requests':
        return operator || access === 'limited' ? Response.json({ verificationRequests: [], next: null }) : denied();
      case '/v1/viewerActions':
        return operator
          ? Response.json({
              resources: [
                {
                  type: 'semantic.context',
                  id: PAGE_GLOBAL_CONTEXT,
                  viewerActions: [
                    { action: 'context:accept', operations: ['subject.accept_candidate'] },
                    { action: 'definitions:publish', operations: ['definitions.import'] },
                  ],
                },
              ],
            })
          : denied();
      case '/v1/grants':
        if (access === 'limited' && url.searchParams.get('resourceId') === PAGE_GLOBAL_CONTEXT) return denied();
        return fallback(input, init);
      case '/v1/openapi.json':
        return Response.json({ paths: { '/v1/collections': { get: { 'x-exposure': 'gate:collections' } } } });
      case '/v1/platform/exposure/management': {
        managementReads++;
        if (access === 'denied' || (access === 'revoked' && managementReads > 1)) return denied();
        if (access === 'limited' && managementReads === 1)
          return Response.json({ code: 'unavailable' }, { status: 503 });
        return Response.json({
          viewer: { accountId: 'reviewer', clientId: 'story-client' },
          actions: { open: operator, close: operator || access === 'revoked' },
          exposureGroups: groups.slice(0, Number(url.searchParams.get('limit') ?? '20')).map((group) => ({
            group,
            open: group === longGroup ? open : group !== 'personal_library',
            at: '2026-12-11T07:12:44.123456Z',
          })),
          next: null,
        });
      }
      case `/v1/platform/exposure/${longGroup}:close`: {
        if (!operator) return denied();
        const changed = open;
        open = false;
        return Response.json({ exposure: { group: longGroup, open, changed } });
      }
    }
    return fallback(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = fallback;
    release();
  };
}

const meta = {
  title: 'Account/Account Access/Staff Tools',
  parameters: { layout: 'fullscreen' },
  args: { access: 'operator' },
  render: ({ access }) => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={access === 'revoked' ? '/platform/exposure' : '/platform/staff'}
      prepareFixture={() => install(access)}
    />
  ),
} satisfies Meta<{ access: Access }>;
export default meta;
type Story = StoryObj<typeof meta>;

async function main(canvasElement: HTMLElement) {
  return within(await within(canvasElement).findByRole('main'));
}

export const Responsibilities: Story = {
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    const tools = within(await view.findByRole('region', { name: m.staff_tools_title() }));
    await tools.findByRole('link', { name: m.moderation_workbench_heading() });
    await expect(tools.getAllByRole('link')).toHaveLength(6);
    await expect(view.queryByText('Reader discussions')).toBeNull();
    await expect(view.queryByText(longGroup)).toBeNull();
    await expect(view.getByRole('link', { name: m.managed_title() })).toHaveAttribute(
      'href',
      localizeHref('/accounts'),
    );
  },
};

export const NoDuties: Story = {
  args: { access: 'denied' },
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    await view.findByText(m.staff_tools_empty());
    await expect(view.queryByText(m.staff_tools_unavailable())).toBeNull();
    await expect(view.queryByRole('button', { name: m.editorial_retry() })).toBeNull();
    await expect(view.queryByText(m.rw_staff_platform())).toBeNull();
  },
};

export const PartialAccess: Story = {
  args: { access: 'limited' },
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    await view.findByText(m.staff_tools_unavailable());
    await expect(view.getByRole('link', { name: m.av_review_title() })).toBeVisible();
    await expect(view.queryByRole('link', { name: m.exposure_title() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.editorial_retry() }));
    await userEvent.click(await view.findByRole('link', { name: m.exposure_title() }));
    await view.findByText(m.exposure_actions_unavailable());
    await expect(view.queryByRole('button', { name: closeLabel() })).toBeNull();
    const grants = view.getByRole('link', { name: m.exposure_grants_link() });
    await expect(grants).toHaveAttribute('href', localizeHref(`/access/${PAGE_GLOBAL_CONTEXT}`));
    await userEvent.click(grants);
    await view.findByRole('heading', { name: m.access_heading() });
    await expect(await view.findByText(m.access_denied())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.access_add_grant() })).toBeNull();
  },
};

function closeLabel() {
  return m.exposure_action_group({ action: m.exposure_close(), group: longGroup });
}

export const ReviewAndReturn: Story = {
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: m.exposure_title() }));
    const close = await view.findByRole('button', { name: closeLabel() });
    await waitFor(() => expect(close).toBeEnabled());
    await userEvent.click(close);
    const review = await view.findByRole('region', { name: m.exposure_confirm_title() });
    await expect(review).toHaveFocus();
    await expect(within(review).getByText(m.exposure_close_effect({ group: longGroup }))).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(close).toHaveFocus();
    await userEvent.click(close);
    await userEvent.click(view.getByRole('button', { name: m.exposure_confirm() }));
    await view.findByText(m.exposure_changed());
    await expect(view.getByRole('region', { name: m.rw_staff_receipt() })).toHaveFocus();
    await expect(view.queryByRole('button', { name: m.exposure_confirm() })).toBeNull();
    await userEvent.click(view.getByRole('link', { name: m.staff_tools_title() }));
    await view.findByRole('link', { name: m.exposure_title() });
  },
};

export const PermissionRemoved: Story = {
  args: { access: 'revoked' },
  play: async ({ canvasElement }) => {
    const view = await main(canvasElement);
    const close = await view.findByRole('button', { name: closeLabel() });
    await waitFor(() => expect(close).toBeEnabled());
    await userEvent.click(close);
    await view.findByRole('button', { name: m.exposure_confirm() });
    await userEvent.click(view.getByRole('button', { name: m.exposure_reload() }));
    await view.findByText(m.exposure_denied());
    await expect(view.queryByText(longGroup, { exact: false })).toBeNull();
    await expect(view.queryByRole('link', { name: m.exposure_grants_link() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.exposure_confirm() })).toBeNull();
    await expect(view.getByText(m.exposure_unknown())).toBeVisible();
  },
};
