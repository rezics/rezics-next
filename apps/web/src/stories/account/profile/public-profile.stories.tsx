import { formatCount } from '../../../features/count';
import { defaultReader } from '../../../subject/reader';
import type { ProfileReading } from '../../../accounts/public-profile/reader-presentation/adapter';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { PublicProfilePage } from '../../../accounts/public-profile/page';
import { storyAccountProfileBinding } from './public-profile-binding';
import { PublicAccountState } from '../../../accounts/public-profile/view';
import { subjectPageMessages, viewTabLabels } from '../../../features/pages/route-support';
import { subjectTabs } from '../../../features/pages/views';
import { getLocale, localizeHref } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory, PageStory, pageReady } from '../../page';
import { installProfileAccessFixture, profileOwner, profileReviewer } from './profile-access-fixture';
import { installActivityReturnFixture } from './activity-return-fixture';
import { profilePage } from './fixtures';
import {
  installPublicProfileReportFixture,
  profileReportAccount,
  profileReportChallenge,
  profileReportHandle,
  profileReportId,
  profileReportProof,
  profileReporter,
  profileReportTraffic,
  profileReportVersion,
} from './public-profile-report-fixture';

const longName = '世界各地的讀者與翻譯者共同維護的獨立閱讀室'.repeat(200).slice(0, 4096);
const longHandle = 'international-reading-room'.padEnd(64, 'x');
const longBio = 'Readers and librarians share reading notes across languages.\n閱讀筆記與翻譯持續更新。\n'
  .repeat(64)
  .slice(0, 4096);

function Example({
  readingState,
  mode = 'human',
}: {
  readingState?: 'conservative' | 'loading' | 'ready';
  mode?: 'human' | 'verified' | 'organization' | 'automated' | 'operator' | 'private' | 'empty' | 'denied' | 'long';
}) {
  const page = profilePage({
    verified: mode === 'verified' || mode === 'organization',
    ...(mode === 'organization' ? { profile: { kind: 'organization', displayName: 'Lantern Press' } } : {}),
    ...(mode === 'automated' || mode === 'operator'
      ? { profile: { automated: true, operatorId: 'public-operator', displayName: 'Reading Assistant' } }
      : {}),
    ...(mode === 'private'
      ? {
          accountOnly: true,
          profile: { publicViews: { posts: false, reviews: false, collections: false, realms: false } },
        }
      : {}),
    ...(mode === 'long'
      ? {
          profile: {
            displayName: longName,
            handle: longHandle,
            bio: longBio,
            links: Array.from({ length: 5 }, (_, index) => ({
              label: `${'閱讀紀錄與翻譯'.repeat(10).slice(0, 63)}${index + 1}`,
              url: `https://example.test/journal/${index + 1}`.padEnd(2048, 'x'),
            })),
          },
        }
      : {}),
    empty: mode === 'empty' || mode === 'private',
    ...(mode === 'denied' ? { activityStatus: 403 } : {}),
  });
  if (mode === 'long' && page.account) page.account = { ...page.account, handle: longHandle };
  const locale = getLocale();
  return (
    <PatternStory visitor="Signed Out" path={`/@${page.account!.handle}`}>
      <AppShell>
        <PublicProfilePage
          profile={storyAccountProfileBinding}
          page={page}
          {...(readingState
            ? {
                reading: {
                  state: readingState,
                  response: readingState,
                  reader: readingState === 'ready' ? { spoilerLevel: 1, suitability: 'blur' } : defaultReader,
                  ...(readingState !== 'conservative' ? { retry: () => {} } : {}),
                } satisfies ProfileReading,
              }
            : {})}
          locale={locale}
          messages={subjectPageMessages()}
          tabs={subjectTabs(page)}
          tabLabels={viewTabLabels()}
          base={`/${locale}/@${page.account!.handle}`}
          {...(mode === 'operator'
            ? { operator: { id: 'public-operator', handle: null, displayName: 'Reading Room' } }
            : {})}
          publicRealms={mode !== 'private'}
          renderJsonLd={false}
        />
      </AppShell>
    </PatternStory>
  );
}

async function profileShellReady(canvasElement: HTMLElement, heading: string = m.public_account_heading()) {
  const canvas = within(canvasElement);
  const main = await canvas.findByRole('main');
  await expect(canvas.getAllByRole('main')).toHaveLength(1);
  const view = within(main);
  await expect(await view.findByRole('heading', { level: 1, name: heading })).toBeVisible();
  return view;
}

const meta = {
  title: 'Account/Profile/Public Profile',
  id: 'pages-accounts-public-profile',
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1440: { name: 'Desktop 1440', styles: { width: '1440px', height: '900px' } },
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Human: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path="/@mira?from=reading%2Bgroup#account-posts"
      prepareFixture={installActivityReturnFixture}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = await profileShellReady(context.canvasElement, 'Mira Okabe');
    const follow = await view.findByRole('button', { name: m.library_follow() });
    follow.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: m.account_action_dialog_title() });
    await expect(within(dialog).getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/@mira?from=reading%2Bgroup#account-posts`)}`,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(follow).toHaveFocus());
    await expect(context.canvasElement.querySelector('[data-slot="profile-staff"] nav')).toBeNull();
    await expect(context.canvasElement.querySelector('[data-slot="account-management-links"]')).toBeNull();
  },
};
export const SignedIn: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={profileReviewer}
      credentialMode="session"
      path="/@mira"
      prepareFixture={() => installProfileAccessFixture('visitor')}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = await profileShellReady(canvasElement, 'Mira Okabe');
    await expect(view.getByRole('link', { name: m.public_account_realms() })).toBeVisible();
    await expect(view.queryByRole('link', { name: m.settings_heading() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.lifecycle_title() })).toBeNull();
  },
};
function linkedProfile(failReadback = false) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={profileReviewer}
      credentialMode="session"
      path="/@mira"
      prepareFixture={() => installProfileAccessFixture('linked', failReadback)}
    />
  );
}
export const LinkedProfile: Story = { render: () => linkedProfile() };
export const FollowReadback: Story = {
  render: () => linkedProfile(true),
  play: async ({ canvasElement }) => {
    const view = await profileShellReady(canvasElement, 'Mira Okabe');
    const visibility = () => view.findByRole('button', { name: m.library_follow_visibility() });
    await userEvent.click(
      await view.findByRole('button', { name: `${m.library_follow()} · ${m.library_visibility_public()}` }),
    );
    await view.findByText(m.library_following());
    const opener = await visibility();
    await userEvent.click(opener);
    const panel = within(await screen.findByRole('dialog'));
    await userEvent.click(await panel.findByText(m.library_visibility_private()));
    await userEvent.click(panel.getByRole('button', { name: m.library_subject_save() }));
    const retry = await panel.findByRole('button', { name: m.status_retry() });
    await expect(panel.queryByRole('radio')).toBeNull();
    await userEvent.click(retry);
    await expect((await panel.findAllByRole('radio'))[0]!).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
    await expect(view.getByRole('button', { name: m.library_follow_unfollow() })).toBeEnabled();
  },
};
export const Owner: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={profileOwner}
      credentialMode="session"
      path="/@mira"
      prepareFixture={() => installProfileAccessFixture('owner')}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = await profileShellReady(canvasElement, 'Mira Okabe');
    const management = await view.findByRole('navigation', { name: m.av_accounts() });
    await expect(management).toHaveAttribute('data-slot', 'account-management-links');
    await expect(management.closest('[data-slot="agent-actions"]')).toBeNull();
    await expect(within(management).getByRole('link', { name: m.managed_actions_profile() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings#profile`,
    );
    const settings = within(management).getByRole('link', { name: m.settings_heading() });
    await expect(within(management).getByRole('link', { name: m.av_accounts() })).toHaveAttribute(
      'href',
      `/${getLocale()}/accounts`,
    );
    await expect(settings).toHaveAttribute('href', `/${getLocale()}/settings`);
    await expect(
      canvasElement.querySelector('main [data-slot="view-tabs"], main [data-slot="profile-staff"] nav'),
    ).toBeNull();
    await expect(view.getByRole('link', { name: m.public_account_realms() })).toBeVisible();
  },
};
export const LifecycleReviewer: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={profileReviewer}
      credentialMode="session"
      path="/@mira"
      prepareFixture={() => installProfileAccessFixture('reviewer')}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = await profileShellReady(canvasElement, 'Mira Okabe');
    const lifecycle = await view.findByRole('link', { name: m.lifecycle_title() });
    await expect(lifecycle.closest('[data-slot="profile-staff"]')).toBeTruthy();
    await expect(lifecycle).toHaveAttribute('href', localizeHref(`/platform/accounts/${profileOwner}`));
    await expect(view.queryByRole('link', { name: m.erasure_title() })).toBeNull();
    await expect(canvasElement.querySelector('main [data-slot="account-management-links"]')).toBeNull();
  },
};
export const ReportProfile: Story = {
  parameters: { reportPreview: true },
  name: 'Report a public profile',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={profileReporter}
      credentialMode="session"
      path={`/@${profileReportHandle}`}
      prepareFixture={installPublicProfileReportFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const view = await profileShellReady(canvasElement, 'Mira Okabe');
    const trigger = await view.findByRole('button', { name: m.report_profile_more() });
    await expect(trigger).toBeVisible();
    await expect(trigger).toBeEnabled();
    await userEvent.click(trigger);
    const sheet = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const actions = sheet
      ? await screen.findByRole('dialog', { name: m.report_profile_more() })
      : await screen.findByRole('menu');
    const report = await waitFor(async () => {
      const action = within(actions).getByRole(sheet ? 'button' : 'menuitem', { name: m.report_profile_action() });
      await expect(action).toBeEnabled();
      await expect(action).not.toHaveAttribute('aria-disabled', 'true');
      return action;
    });
    await userEvent.click(report);
    const dialog = await screen.findByRole('dialog', { name: m.report_profile_action() });
    await userEvent.click(within(dialog).getByRole('radio', { name: m.report_spam() }));
    await userEvent.click(await within(dialog).findByRole('button', { name: profileReportChallenge }));
    await userEvent.click(within(dialog).getByRole('button', { name: m.report_submit() }));

    const traffic = profileReportTraffic();
    await waitFor(() => expect(traffic.reports).toHaveLength(1));
    await expect(traffic.reports[0]).toEqual({
      authorization: 'Bearer recorded-story-token',
      key: expect.stringMatching(/^"[0-9a-f-]{36}"$/i),
      body: {
        target: { kind: 'account', id: profileReportAccount },
        profileVersion: profileReportVersion,
        reason: 'spam',
        botToken: profileReportProof,
      },
    });
    await within(dialog).findByRole('status', { name: m.report_success() });
    await waitFor(() => expect(dialog).not.toBeInTheDocument(), { timeout: 3000 });
    const receipt = await view.findByRole('link', { name: m.reporter_status_view() });
    await expect(receipt).toHaveAttribute('href', localizeHref(`/moderation/reports/${profileReportId}`));
    await userEvent.click(receipt);
    await canvas.findByRole('heading', { level: 1, name: m.reporter_status_heading() });
    const status = within(canvas.getByRole('main'));
    await expect(await status.findByText(m.reporter_status_pending(), { exact: true })).toBeVisible();
    await expect(status.getByText(m.public_account_heading(), { exact: true })).toBeVisible();
    await userEvent.click(status.getByText(m.reporter_status_reference(), { exact: true }));
    await expect(status.getByText(profileReportId, { exact: true })).toBeVisible();
    await expect(status.getByText(`account ${profileReportAccount}`, { exact: true })).toBeVisible();
    await expect(traffic.reports).toHaveLength(1);
    await expect(traffic.reporterReads).toContain('reporter');
  },
};
export const Verified: Story = {
  render: () => <Example mode="verified" />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-slot="agent-verified"] a')).toBeTruthy();
    const profile = await profileShellReady(canvasElement, 'Haruka Aizawa');
    const activity = within(profile.getByRole('navigation', { name: m.settings_public_activity_heading() }));
    await expect(activity.getByRole('link', { name: m.subject_overview() })).toHaveAttribute('aria-current', 'page');
    await expect(
      activity.getByRole('link', {
        name: `${m.subject_posts()} ${formatCount({ value: 4, relation: 'lower_bound' }, getLocale())}`,
      }),
    ).toHaveAttribute('href', `/${getLocale()}/@haruka/posts`);
    await expect(activity.queryByRole('link', { name: m.subject_details() })).toBeNull();
    const more = within(profile.getByRole('navigation', { name: m.public_account_more() }));
    await expect(more.getByRole('link', { name: m.subject_details() })).toHaveAttribute(
      'href',
      `/${getLocale()}/@haruka/details`,
    );
    const link = more.getByRole('link', { name: m.public_account_realms() });
    link.focus();
    await expect(link).toHaveFocus();
    await userEvent.tab();
  },
};
export const Organization: Story = { render: () => <Example mode="organization" /> };
export const Automated: Story = {
  render: () => <Example mode="automated" />,
  play: async ({ canvasElement }) => {
    await profileShellReady(canvasElement, 'Reading Assistant');
    await expect(within(canvasElement).getByText(m.public_account_automated())).toBeVisible();
    await expect(canvasElement.querySelector('a[href$="/@"]')).toBeNull();
  },
};
export const HandlelessOperator: Story = {
  render: () => <Example mode="operator" />,
  play: async ({ canvasElement }) => {
    await profileShellReady(canvasElement, 'Reading Assistant');
    await expect(within(canvasElement).getByText('Reading Room')).toBeVisible();
    await expect(canvasElement.querySelector('a[href$="/@"]')).toBeNull();
  },
};
export const PrivateActivity: Story = {
  render: () => <Example mode="private" />,
  play: async ({ canvasElement }) => {
    const profile = await profileShellReady(canvasElement, 'Mira Okabe');
    await expect(profile.queryByRole('link', { name: m.public_account_realms() })).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="view-tabs"]')).toBeNull();
    await expect(
      canvasElement.querySelector(
        'main a[href$="/posts"], main a[href$="/reviews"], main a[href$="/discussion"], main a[href$="/collections"]',
      ),
    ).toBeNull();
    for (const name of [
      m.subject_posts(),
      m.subject_reviews(),
      m.subject_discussion(),
      m.subject_lists(),
      m.subject_collections(),
    ])
      await expect(profile.queryByRole('heading', { level: 2, name })).toBeNull();
    await expect(canvasElement.querySelector('main [data-slot="count"]')).toBeNull();
    await expect(profile.queryByText(m.subject_section_failed())).toBeNull();
    await expect(profile.queryByRole('link', { name: m.subject_section_retry() })).toBeNull();
  },
};
export const LongContent: Story = {
  render: () => <Example mode="long" />,
  play: async ({ canvasElement }) => {
    await profileShellReady(canvasElement, longName);
    const card = canvasElement.querySelector<HTMLElement>('[data-slot="agent-profile-card"]')!;
    const description = card.querySelector<HTMLElement>('[data-slot="agent-description"]')!;
    const heading = within(card).getByRole('heading', { level: 1, name: longName });
    await expect(heading).toHaveClass('font-sans');
    await expect(within(description).getByText(longBio, { normalizer: (text) => text })).toBeVisible();
    await expect(within(description).getAllByRole('link')).toHaveLength(5);
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    if (window.matchMedia('(max-width: 639px)').matches) {
      const content = description.getBoundingClientRect();
      const name = heading.getBoundingClientRect();
      await expect(content.left).toBeLessThan(name.left);
      await expect(content.width).toBeGreaterThan(name.width);
      await expect(content.top).toBeGreaterThanOrEqual(name.bottom);
    }
  },
};
export const EmptyActivity: Story = { render: () => <Example mode="empty" /> };
export const DeniedActivity: Story = { render: () => <Example mode="denied" /> };
export const Preparing: Story = {
  render: () => (
    <PatternStory visitor="Signed Out" path="/@mira">
      <AppShell>
        <PublicAccountState page state="preparing" retry={() => {}} />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const view = await profileShellReady(canvasElement);
    await expect(view.getByRole('status')).toHaveTextContent(m.public_account_preparing());
  },
};
export const Denied: Story = {
  render: () => (
    <PatternStory visitor="Signed Out" path="/@mira">
      <AppShell>
        <PublicAccountState page state="denied" />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const view = await profileShellReady(canvasElement);
    await expect(view.getByRole('status')).toHaveTextContent(m.public_account_denied());
  },
};
export const Unavailable: Story = {
  render: () => (
    <PatternStory visitor="Signed Out" path="/@mira">
      <AppShell>
        <PublicAccountState page state="unavailable" retry={() => {}} />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const view = await profileShellReady(canvasElement);
    await expect(view.getByRole('alert')).toHaveTextContent(m.public_account_unavailable());
  },
};

export const ConservativeReading: Story = { render: () => <Example readingState="conservative" /> };
export const RecoveringReading: Story = { render: () => <Example readingState="loading" /> };
export const AdmittedReading: Story = { render: () => <Example readingState="ready" /> };
