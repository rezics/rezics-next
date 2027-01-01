import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { exposureGroupName } from '../../../platform/exposure/groups';
import { PlatformExposurePage } from '../../../platform/exposure/page';
import type { Page } from '../../../platform/exposure/data';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

// Illustrative Page fixtures cover presentation states; they do not claim installed data or native permission proof.
const unavailable: Page = { status: 'unavailable', discovery: { status: 'unavailable' } };
const checked = '2026-10-31T00:00:00.123456Z';
const managementOnly: Extract<Page, { status: 'ready' }> = {
  status: 'ready',
  discovery: { status: 'unavailable' },
  current: {
    status: 'available',
    viewer: { accountId: 'story-account', clientId: 'story-client' },
    actions: { open: false, close: false },
    exposureGroups: [{ group: 'collections', open: false, grantOnly: false, at: checked }],
    next: null,
  },
};
const readOnly: Page = {
  ...managementOnly,
  current: {
    ...managementOnly.current,
    exposureGroups: ['catalogue_contribution_review_and_publication_notifications', 'collections', 'search'].map(
      (group) => ({ group, open: group !== 'collections', grantOnly: false, at: checked }),
    ),
  },
};
// A complete first read after an expired cursor. Include IDs with matching ends and IDs that both read “Messages” in English.
const catalogue = [
  'account_erasure',
  'agent_verification',
  'application_data',
  'catalogue_contribution_review_and_publication_notifications',
  'catalogue_correction_review_and_publication_notifications',
  'collections',
  'content_favorites',
  'definition_publication',
  'library_portability',
  'messages',
  'messaging',
  'payment_methods',
  'personal_library',
  'private_files',
  'profile_search',
  'purchases',
  'reading_progress',
  'realm_book_labels',
  'realm_discussion_classification',
  'realm_discussion_directory',
  'search',
  'search_advanced',
  'selling',
  'subject_identity',
];
const direct = new Set([
  'application_data',
  'content_favorites',
  'messaging',
  'payment_methods',
  'private_files',
  'profile_search',
  'realm_book_labels',
  'realm_discussion_classification',
]);
function cataloguePage(cursor?: string): Page {
  const start = cursor ? 20 : 0;
  return {
    ...managementOnly,
    current: {
      ...managementOnly.current,
      exposureGroups: catalogue.slice(start, start + 20).map((group) => ({
        group,
        open: ['collections', 'reading_progress', 'search'].includes(group),
        grantOnly: direct.has(group),
        at: cursor ? '2026-10-31T00:02:00.456789Z' : checked,
      })),
      next: cursor ? null : 'more',
    },
  };
}
const openOnly: Extract<Page, { status: 'ready' }> = {
  status: 'ready',
  discovery: { status: 'available', groups: ['collections'] },
  current: {
    ...managementOnly.current,
    actions: { open: true, close: false },
  },
};
const invalidContinuation: Page = {
  status: 'invalid-cursor',
  discovery: { status: 'available', groups: ['collections', 'search'] },
};
const meta = {
  title: 'Staff/Platform/Exposure Management',
  id: 'pages-platform-exposure-closed-native-dependency',
  component: PlatformExposurePage,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Illustrative closed-state page composition in the existing app shell at /platform/exposure. PatternStory supplies context without running production route guards; these DTOs do not establish native authority or signed-out route access.',
      },
    },
  },
  render: (args) => (
    <PatternStory visitor={args.initial.status === 'signed-out' ? 'Signed Out' : 'Signed In'} path="/platform/exposure">
      <AppShell>
        <PlatformExposurePage {...args} />
      </AppShell>
    </PatternStory>
  ),
  args: {
    initial: unavailable,
    io: {
      read: async () => unavailable,
      change: async () => ({ status: 'not-sent' as const, current: unavailable }),
    },
  },
} satisfies Meta<typeof PlatformExposurePage>;
export default meta;
type Story = StoryObj<typeof meta>;

async function closedPageReady(canvasElement: HTMLElement, refusal: string) {
  const canvas = within(canvasElement);
  const main = await canvas.findByRole('main');
  await expect(canvas.getAllByRole('main')).toHaveLength(1);
  const view = within(main);
  await expect(view.getByRole('heading', { level: 1, name: m.exposure_title() })).toBeVisible();
  await expect(view.getByText(refusal)).toBeVisible();
  await expect(view.queryByRole('link', { name: m.exposure_grants_link() })).toBeNull();
  await expect(view.queryByRole('button', { name: m.exposure_confirm() })).toBeNull();
}

export const Unavailable: Story = {
  play: async ({ canvasElement }) => {
    await closedPageReady(canvasElement, m.exposure_unavailable());
    await expect(within(canvasElement).getByRole('button', { name: m.exposure_reload() })).toBeEnabled();
  },
};
export const SignedOut: Story = {
  args: { initial: { status: 'signed-out', discovery: { status: 'unavailable' } } },
  play: async ({ canvasElement }) => {
    await closedPageReady(canvasElement, m.exposure_signed_out());
  },
};
export const Denied: Story = {
  args: { initial: { status: 'denied', discovery: { status: 'unavailable' } } },
  play: async ({ canvasElement }) => {
    await closedPageReady(canvasElement, m.exposure_denied());
  },
};

export const ManagementOnly: Story = {
  name: 'Read public status, then lose access on reload',
  args: {
    initial: readOnly,
    io: {
      ...meta.args.io,
      read: async () => ({ status: 'denied', discovery: { status: 'available', groups: ['search'] } }),
    },
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.exposure_state_closed())).toBeVisible();
    const group = 'catalogue_contribution_review_and_publication_notifications';
    await expect(view.getByText(exposureGroupName(group))).toBeVisible();
    await expect(view.queryByText(group)).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.exposure_show_source() }));
    await expect(view.getByText(group)).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.exposure_hide_source() }));
    await expect(view.getByRole('link', { name: m.exposure_grants_link() })).toHaveAttribute(
      'href',
      localizeHref(`/access/${PAGE_GLOBAL_CONTEXT}`),
    );
    await expect(
      view.queryByRole('button', {
        name: m.exposure_action_group({ action: m.exposure_open(), group: exposureGroupName('collections') }),
      }),
    ).toBeNull();
    await expect(
      view.queryByRole('button', {
        name: m.exposure_action_group({ action: m.exposure_close(), group: exposureGroupName('collections') }),
      }),
    ).toBeNull();
  },
};

export const InvalidContinuation: Story = {
  name: 'Recover an expired page and inspect the next groups',
  args: { initial: invalidContinuation, io: { ...meta.args.io, read: async (query) => cataloguePage(query?.cursor) } },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.exposure_invalid_cursor())).toBeVisible();
    const groups = view.getByRole('list', { name: m.exposure_groups() });
    await expect(groups).toHaveAccessibleDescription(m.exposure_unknown());
    await expect(within(groups).getAllByRole('listitem')).toHaveLength(2);
    await expect(within(groups).queryByRole('button')).toBeNull();
    await expect(view.getByRole('button', { name: m.exposure_first_page() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.exposure_confirm() })).toBeNull();
  },
};

export const ChangedAgain: Story = {
  name: 'Recorded opening followed by a closed observation',
  args: {
    initial: openOnly,
    io: {
      read: async () => openOnly,
      change: async (operation) => ({
        status: 'recorded',
        operation,
        receipt: { group: operation.group, open: true, changed: true },
        current: openOnly,
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(
      view.getByRole('button', {
        name: m.exposure_action_group({ action: m.exposure_open(), group: exposureGroupName('collections') }),
      }),
    );
    await userEvent.click(view.getByRole('button', { name: m.exposure_confirm() }));
    const receipt = within(await view.findByRole('region', { name: m.rw_staff_receipt() }));
    await expect(receipt.getByText(m.exposure_changed())).toBeVisible();
    await expect(receipt.getByText(m.exposure_state_closed())).toBeVisible();
    await expect(receipt.queryByText(m.exposure_recorded())).toBeNull();
  },
};

export const UncertainCommand: Story = {
  args: {
    initial: openOnly,
    io: {
      read: async () => openOnly,
      change: async (operation) => ({ status: 'uncertain', operation, current: openOnly }),
    },
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(
      view.getByRole('button', {
        name: m.exposure_action_group({ action: m.exposure_open(), group: exposureGroupName('collections') }),
      }),
    );
    const review = view.getByRole('region', { name: m.exposure_confirm_title() });
    await expect(review).toHaveFocus();
    await expect(within(review).getByText(m.exposure_open_effect({ group: 'collections' }))).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.exposure_confirm() }));
    await expect(view.getByText(m.exposure_uncertain())).toBeVisible();
    await expect(view.getByRole('button', { name: m.exposure_retry() })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(view.queryByRole('button', { name: m.exposure_cancel() })).toBeNull();
    await expect(view.getByRole('button', { name: m.exposure_retry() })).toBeEnabled();
  },
};
