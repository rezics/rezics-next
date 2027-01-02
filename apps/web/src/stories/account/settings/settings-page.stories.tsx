import { AccountHandoffPreview } from '../security/account-example';
import {
  accountHandoff,
  accountIdentityAndSafety,
  prepareSettingsAccount,
  prepareApplicant,
  preparePublishedApplicant,
} from './account-identity.interaction';
import { sharedVersionRecovery } from './notification-version.interaction';
import { chooseVisibility, preferenceControls } from './preference-controls.interaction';
import { savingBoundaries } from './saving-boundaries.interaction';
import { personalAgentStarts } from '@rezics/client/agent-starts';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useQueryClient } from '@tanstack/react-query';
import { isRedirect, useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests, requestForStory } from '../../../../.storybook/react-start';
import {
  prepareRoutedReadingFixture,
  readingFixture,
  readingPageFixture,
} from '../../../kernel/fake/settings-preferences-reading';
import { selectHomeFeedStory } from '../../../kernel/fake/home-feed-stories';
import { defaults } from '../../../feeds/tuning';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { syncTopics } from '../../../account-sync/selection';
import { storyViewerId } from '../../../kernel/fake/identities';
import settingsPreferencesRecording from '../../../kernel/recorded/settings-preferences.json';
import { notificationName } from '../../../settings/notification-target';
import { demoAgentSubjects } from '../../../kernel/agent-fixtures';
import { exampleAccountId } from '../../../kernel/fake/settings-account';
import { setFakeVerificationState } from '../../../kernel/fake/verification';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { requirePrivatePageAccess } from '../../../session/guard';
import { sessionQuery } from '../../../session/query';
import { PageHeading } from '../../../shell/page-heading';
import { AppShell } from '../../../shell/shell';
import { PageStory, pageReady, PatternStory, type PageStoryContext } from '../../page';
import { selectSettingsCategory, settingsNavigation } from './category-navigation';

const meta = {
  title: 'Account/Settings/Settings Page',
  id: 'pages-account-settings',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const levelTitles = [m.settings_spoiler_0_title, m.settings_spoiler_1_title, m.settings_spoiler_2_title] as const;

function SettingsSignInRedirect() {
  const queryClient = useQueryClient();
  const publicHref = useLocation({ select: (location) => location.publicHref });
  const [signIn, setSignIn] = useState<string>();
  const [error, setError] = useState<{ cause: unknown }>();
  useEffect(() => {
    let active = true;
    void requirePrivatePageAccess({ context: { queryClient }, location: { publicHref } }).then(
      () => {
        if (active) setError({ cause: new Error('Expected signed-out Settings to redirect') });
      },
      (failure: unknown) => {
        if (!active) return;
        if (isRedirect(failure) && failure.options.href) setSignIn(failure.options.href);
        else setError({ cause: failure });
      },
    );
    return () => {
      active = false;
    };
  }, [publicHref, queryClient]);
  if (error) throw error.cause;
  return (
    <AppShell>
      <article className="mx-auto max-w-2xl space-y-4 p-6">
        <PageHeading>{m.settings_heading()}</PageHeading>
        {signIn ? <a href={signIn}>{m.account_sign_in()}</a> : <p role="status">{m.settings_sections_loading()}</p>}
      </article>
    </AppShell>
  );
}

/** The page shows the recorded level as chosen and the other controls ready to change. */
async function settingsReady(context: { canvasElement: HTMLElement }, expectVerification = true) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  await view.findByRole('heading', { level: 1, name: m.settings_heading() });
  const chosen = levelTitles[settingsPreferencesRecording.spoilerLevel]!();
  await expect(await view.findByRole('radio', { name: chosen })).toBeChecked();
  await expect(await view.findByRole('switch', { name: m.settings_suitability_title() })).toHaveAttribute(
    'aria-checked',
    settingsPreferencesRecording.suitability === 'show' ? 'true' : 'false',
  );
  const notices = await selectSettingsCategory(context.canvasElement, m.settings_notifications_heading());
  const notificationGroup = await notices.findByRole('group', { name: m.settings_notifications_heading() });
  const notificationView = within(notificationGroup);
  const notificationSwitches = await notificationView.findAllByRole('switch');
  const notifications = Object.entries(settingsPreferencesRecording.notifications);
  await expect(notificationSwitches).toHaveLength(notifications.length);
  for (const [index, [kind, checked]] of notifications.entries()) {
    const control = notificationSwitches[index]!;
    await expect(control).toHaveAccessibleName(notificationName(kind));
    if (checked) await expect(control).toBeChecked();
    else await expect(control).not.toBeChecked();
  }
  await expect(
    notificationView.getByRole('link', { name: m.settings_notifications_watches_destination() }),
  ).toHaveAttribute('href', '#watches');
  const mandatory = within(
    notificationView.getByRole('complementary', { name: m.settings_notifications_policy_heading() }),
  );
  await expect(mandatory.getByText(m.settings_notification_moderation_decision())).toBeVisible();
  const account = await selectSettingsCategory(context.canvasElement, m.settings_account_heading());
  await account.findByRole('button', { name: m.account_sign_out() });
  const privacy = await selectSettingsCategory(context.canvasElement, m.settings_privacy_heading());
  await expect(await privacy.findByRole('switch', { name: m.thread_draft_autosave() })).toBeVisible();
  await expect(await privacy.findByRole('switch', { name: m.studio_tab_recover() })).toBeVisible();
  await privacy.findByRole('heading', { level: 2, name: m.library_collections_heading() });
  const collectionRow = (await privacy.findByRole('link', { name: 'Books to revisit' })).closest('li');
  if (!collectionRow) throw new Error('Collection row missing');
  await privacy.findByRole('link', { name: /unusually long Collection title/i });
  await within(collectionRow).findByRole('combobox', { name: m.settings_privacy_visibility_label() });
  const profile = await selectSettingsCategory(context.canvasElement, m.settings_profile_heading());
  await profile.findByRole('heading', { level: 2, name: m.settings_profile_heading() });
  await profile.findByRole('textbox', { name: m.settings_profile_display_name() });
  await profile.findByRole('textbox', { name: m.settings_profile_biography() });
  const activity = await selectSettingsCategory(context.canvasElement, m.settings_public_activity_heading());
  await activity.findByRole('heading', { level: 2, name: m.settings_public_activity_heading() });
  for (const label of [
    m.settings_public_posts(),
    m.settings_public_reviews(),
    m.settings_public_collections(),
    m.settings_public_realms(),
  ])
    await activity.findByRole('switch', { name: label });
  await expect(activity.queryByRole('switch', { name: m.settings_public_speakers() })).toBeNull();
  if (expectVerification) {
    const verification = await selectSettingsCategory(context.canvasElement, m.settings_verification_heading());
    await verification.findByRole('heading', { level: 2, name: m.settings_verification_heading() });
  }
  await selectSettingsCategory(context.canvasElement, m.settings_reading_heading());
}

function verificationStory(state: 'none' | 'pending' | 'approved' | 'rejected', path = '/settings#verification') {
  const accountId = path === '/settings#verification' ? exampleAccountId : undefined;
  setFakeVerificationState(state, accountId);
  return <PageStory visitor="Signed In" path={path} accountId={accountId} prepareSessionOnEntry />;
}

export const SignedIn: Story = {
  name: 'Owner',
  beforeEach: prepareSettingsAccount,
  render: () => <AccountHandoffPreview>{verificationStory('none', '/settings')}</AccountHandoffPreview>,
};

export const PersonalAssistant: Story = {
  ...SignedIn,
  name: 'Connect my assistant',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const finder = await canvas.findByRole('searchbox', { name: m.rwsettingsearch_label() });
    const connect = m.settings_account_assistant_connect();
    await userEvent.type(finder, connect);
    const results = within(await canvas.findByRole('navigation', { name: m.rwsettingsearch_label() }));
    await expect(results.getByText(connect).closest('a')).toHaveAttribute('href', '#account');
    await userEvent.keyboard('{Enter}');
    const account = within(await canvas.findByRole('region', { name: m.settings_account_heading() }));
    await waitFor(() => expect(account.getByRole('heading', { name: m.settings_account_heading() })).toHaveFocus());
    await selectSettingsCategory(context.canvasElement, m.settings_reading_heading());
    const returned = await selectSettingsCategory(context.canvasElement, m.settings_account_heading(), 'keyboard');
    await expect(returned.getAllByText(syncTopics()[0]!, { selector: 'summary' })).toHaveLength(1);
    await userEvent.click(returned.getByText(connect));
    const task = returned.getByRole('combobox', { name: m.settings_account_assistant_task() });
    const body = within(context.canvasElement.ownerDocument.body);
    async function chooseTask(label: string) {
      await userEvent.click(task);
      const menu = await body.findByRole('listbox');
      await userEvent.click(within(menu).getByRole('option', { name: label }));
      await waitFor(() => expect(task).toHaveAttribute('aria-expanded', 'false'));
      await waitFor(() => expect(task).toHaveFocus());
    }
    await expect(task).toHaveTextContent(m.settings_account_assistant_memos());
    await chooseTask(m.settings_account_assistant_year());
    const year = personalAgentStarts.find(({ id }) => id === 'year')!;
    await expect(task).toHaveAccessibleDescription(m.settings_account_assistant_year_access());
    await expect(returned.getByText(/rezics-agent connect/, { selector: 'code' }).textContent).toBe(year.command);
    await chooseTask(m.settings_account_assistant_memos());
    const manage = returned.getByRole('link', { name: m.settings_account_assistant_manage() });
    const href = 'https://auth.example.test/security#devices';
    await expect(manage).toHaveAttribute('href', href);
    await expect(manage).toHaveAttribute('referrerpolicy', 'no-referrer');
    manage.focus();
    await userEvent.keyboard('{Enter}');
    const preview = await body.findByRole('dialog', { name: m.conversation_local_preview() });
    await waitFor(() => expect(within(preview).getByText(href)).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(manage).toHaveFocus());
  },
};

async function expectAvatarAdvice(canvasElement: HTMLElement, state: 'allowed' | 'denied' | 'unavailable') {
  const main = within(await within(canvasElement).findByRole('main'));
  const avatar = within(await main.findByRole('group', { name: m.settings_profile_avatar() }));
  const message = {
    allowed: m.settings_profile_avatar_advice_allowed,
    denied: m.settings_profile_avatar_advice_denied,
    unavailable: m.settings_profile_avatar_advice_unavailable,
  }[state]();
  await expect(await avatar.findByText(message, { selector: '[role="status"]' })).toBeVisible();
  const choose = avatar.getByRole('button', { name: m.settings_profile_choose_avatar() });
  const retry = avatar.queryByRole('button', { name: m.settings_profile_avatar_advice_retry() });
  if (state === 'allowed') {
    await expect(choose).toBeEnabled();
    await expect(retry).toBeNull();
  } else {
    await expect(choose).toBeDisabled();
    await expect(retry).toBeEnabled();
    const name = main.getByRole('textbox', { name: m.settings_profile_display_name() });
    await userEvent.clear(name);
    await userEvent.type(name, 'Avery Lin');
    await expect(main.getByRole('button', { name: m.settings_profile_save() })).toBeEnabled();
    await expect(name).toHaveValue('Avery Lin');
    await expect(choose).toBeDisabled();
  }
}

export const AvatarUploadDenied: Story = {
  name: 'Profile with avatar uploads denied',
  render: () => <PageStory visitor="Signed In" path="/settings?profile=avatar-denied#profile" />,
  play: ({ canvasElement }) => expectAvatarAdvice(canvasElement, 'denied'),
};

export const AvatarUploadUnavailable: Story = {
  name: 'Profile with avatar availability unknown',
  render: () => <PageStory visitor="Signed In" path="/settings?profile=avatar-unavailable#profile" />,
  play: ({ canvasElement }) => expectAvatarAdvice(canvasElement, 'unavailable'),
};

export const ProfileWorkspace: Story = {
  name: 'Profile draft and section navigation',
  render: () => <PageStory visitor="Signed In" accountId="story-viewer" path="/settings?profile=self#profile" />,
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const main = within(within(canvasElement).getByRole('main'));
    const name = await main.findByRole('textbox', { name: m.settings_profile_display_name() });
    await expect(main.getByText('story-viewer', { selector: 'bdi' })).toBeVisible();
    await expectAvatarAdvice(canvasElement, 'allowed');
    await userEvent.clear(name);
    await userEvent.type(name, 'Mira Chen');
    const navigation = await settingsNavigation(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const current = navigation.getByRole('link', { name: m.settings_profile_heading() });
    await expect(current).toHaveAttribute('aria-current', 'location');
    await expect(current.closest('[data-shell-context-navigation-host]')).not.toBeNull();
    await expect(canvasElement.ownerDocument.querySelectorAll('[data-settings-sections]')).toHaveLength(1);
    await expect(navigation.getByRole('link', { name: m.managed_back() })).toBeVisible();
    const menu = page.queryByRole('dialog', { name: m.shell_navigation() });
    if (menu) {
      await waitFor(() => expect(menu.contains(canvasElement.ownerDocument.activeElement)).toBe(true));
      current.focus();
      await expect(current).toHaveFocus();
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(menu).not.toBeInTheDocument());
      await expect(page.queryByRole('dialog', { name: m.shell_navigation() })).toBeNull();
      await waitFor(() =>
        expect(
          main.getByRole('button', { name: `${m.settings_sections_label()} · ${m.settings_profile_heading()}` }),
        ).toHaveFocus(),
      );
    }
    await expect(main.getByRole('textbox', { name: m.settings_profile_display_name() })).toBe(name);
    await selectSettingsCategory(canvasElement, m.settings_search_heading());
    await expect(name).not.toBeVisible();
    const review = await main.findByRole('group', { name: m.rwunsavedprefs_review() });
    await expect(within(review).getByRole('link', { name: m.settings_profile_heading() })).toHaveAttribute(
      'href',
      '#profile',
    );
    await expect(review.scrollWidth).toBeLessThanOrEqual(review.clientWidth + 1);
    await selectSettingsCategory(canvasElement, m.settings_profile_heading(), 'keyboard');
    await expect(main.queryByRole('group', { name: m.rwunsavedprefs_review() })).toBeNull();
    await expect(name).toHaveValue('Mira Chen');
    await waitFor(() => expect(name).toHaveFocus());
    await expect(page.queryByRole('alertdialog')).toBeNull();
    await expect(main.getByRole('article').scrollWidth).toBeLessThanOrEqual(main.getByRole('article').clientWidth + 1);
  },
};

export const SectionFinder: Story = {
  name: 'Find a settings section',
  render: () => <PageStory visitor="Signed In" path="/settings" />,
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const main = within(within(canvasElement).getByRole('main'));
    await main.findByRole('region', { name: m.settings_reading_heading() });
    const canvas = within(canvasElement);
    const search = { name: m.rwsettingsearch_label() };
    const display = { name: m.settings_display_heading() };
    const notifications = { name: m.settings_notifications_heading() };
    const finder = await canvas.findByRole('searchbox', search);
    await userEvent.type(finder, 'zzzxqv');
    await main.findByText(m.rwsettingsearch_none());
    await userEvent.click(canvas.getByRole('button', { name: m.rwsettingsearch_clear() }));
    await expect(finder).toHaveValue('');
    await expect(main.queryByRole('navigation', search)).toBeNull();
    await userEvent.type(finder, notifications.name);
    const results = within(await main.findByRole('navigation', search));
    await expect(results.queryByRole('link', display)).toBeNull();
    await expect(results.getByRole('link', notifications)).toHaveAttribute('href', '#notifications');
    await expect(finder).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const panel = within(await main.findByRole('region', { name: m.inbox_notification_preferences() }));
    await waitFor(() => expect(panel.getByRole('heading', notifications)).toHaveFocus());
    await expect(await panel.findByRole('switch', { name: m.settings_notification_reply() })).toBeVisible();

    const reopened = await settingsNavigation(canvasElement);
    await expect(finder).toHaveValue('');
    await expect(reopened.getByRole('link', display)).toBeVisible();
    const selected = reopened.getByRole('link', { ...notifications, current: 'location' });
    await expect(selected).toHaveAttribute('href', '#notifications');
    const reopenedMenu = selected.closest('[role="dialog"]');
    if (reopenedMenu) {
      await waitFor(() => expect(reopenedMenu.contains(canvasElement.ownerDocument.activeElement)).toBe(true));
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(reopenedMenu).not.toBeInTheDocument());
    }
  },
};

const categoryRequests: { method: string; path: string; key: string | null; body: string }[] = [];

/** One regression runs the generated route and its default Settings composition, including an unresolved save. */
export const FocusedCategories: Story = {
  name: 'Retained category drafts',
  tags: ['!dev'],
  beforeEach: () => {
    categoryRequests.length = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.hostname === 'kernel.local') {
        const request = new Request(input instanceof Request ? input : url, init);
        categoryRequests.push({
          method: request.method,
          path: url.pathname,
          key: request.headers.get('idempotency-key'),
          body: request.method === 'GET' ? '' : await request.clone().text(),
        });
      }
      return original(input, init);
    }) as typeof fetch;
    return () => {
      globalThis.fetch = original;
    };
  },
  render: () => <PageStory visitor="Signed In" path="/settings?profile=self&reading-state=lost&from=account#unknown" />,
  play: async (context) => {
    await context.step(
      "Settings shows one selected category and retains the same viewer's drafts and unresolved commands across category navigation",
      async () => {
        await pageReady(context);
        const canvas = within(within(context.canvasElement).getByRole('main'));
        const selected = async (id: string, label: string) => {
          await waitFor(() => {
            expect(context.canvasElement.querySelectorAll('[data-settings-panel]:not([hidden])')).toHaveLength(1);
            expect(context.canvasElement.querySelector('[data-settings-panel]:not([hidden])')).toHaveAttribute(
              'data-settings-panel',
              id,
            );
            const rail = within(context.canvasElement).queryByRole('region', { name: m.settings_sections_label() });
            if (rail) {
              expect(rail.querySelectorAll('[aria-current="location"]')).toHaveLength(1);
              expect(within(rail).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'location');
            } else {
              expect(canvas.getByRole('button', { name: `${m.settings_sections_label()} · ${label}` })).toBeVisible();
            }
          });
          const url = new URL(requestForStory().url);
          await expect(url.searchParams.get('from')).toBe('account');
          await expect(url.searchParams.get('profile')).toBe('self');
          await expect(url.searchParams.get('reading-state')).toBe('lost');
        };
        const writes = () => categoryRequests.filter((request) => request.method !== 'GET');
        await selected('reading', m.settings_reading_heading());
        await expect(context.canvasElement.querySelector('[data-settings-panel="profile"]')).toBeNull();
        await expect(
          categoryRequests.some(({ path }) => /\/profile$|\/collections|verification|avatar-upload-advice/.test(path)),
        ).toBe(false);

        // Keyboard selection focuses the selected heading without a discard decision.
        const navigation = await settingsNavigation(context.canvasElement);
        navigation.getByRole('link', { name: m.settings_profile_heading() }).focus();
        await userEvent.keyboard('{Enter}');
        await selected('profile', m.settings_profile_heading());
        const name = await canvas.findByRole('textbox', { name: m.settings_profile_display_name() });
        await expect(canvas.getByRole('heading', { level: 2, name: m.settings_profile_heading() })).toHaveFocus();
        await userEvent.clear(name);
        await userEvent.type(name, 'Unfinished profile name');
        await expectAvatarAdvice(context.canvasElement, 'allowed');
        await expect(categoryRequests).toContainEqual({
          method: 'GET',
          path: '/v1/media/avatar-upload-advice',
          key: null,
          body: '',
        });
        await expect(writes()).toHaveLength(0);
        const profileReads = categoryRequests.filter(({ path }) => path.endsWith('/profile')).length;

        await selectSettingsCategory(context.canvasElement, m.settings_reading_heading());
        await selected('reading', m.settings_reading_heading());
        await expect(name).not.toBeVisible();
        await userEvent.click(canvas.getByRole('radio', { name: m.settings_spoiler_1_title() }));
        await canvas.findByText(m.settings_reading_uncertain_title());
        await expect(writes()).toHaveLength(1);
        const original = { ...writes()[0]! };
        await expect(original.key).toBeTruthy();

        window.history.back();
        await selected('profile', m.settings_profile_heading());
        await expect(canvas.getByRole('textbox', { name: m.settings_profile_display_name() })).toBe(name);
        await expect(name).toHaveValue('Unfinished profile name');
        const review = within(await canvas.findByRole('group', { name: m.rwunsavedprefs_review() }));
        await expect(review.getByRole('link', { name: m.settings_reading_heading() })).toHaveAttribute(
          'href',
          '#reading',
        );
        await expect(review.getAllByRole('link')).toHaveLength(1);
        await expect(writes()).toEqual([original]);
        await expect(categoryRequests.filter(({ path }) => path.endsWith('/profile'))).toHaveLength(profileReads);
        await expect(within(document.body).queryByRole('alertdialog')).toBeNull();

        window.history.forward();
        await selected('reading', m.settings_reading_heading());
        await canvas.findByText(m.settings_reading_uncertain_title());
        await expect(writes()).toEqual([original]);
        // Only this explicit action replays the exact immutable original; navigation sent nothing.
        await userEvent.click(canvas.getByRole('button', { name: m.settings_reading_retry_original() }));
        await waitFor(() => expect(writes()).toEqual([original, original]));
        await selectSettingsCategory(context.canvasElement, m.settings_profile_heading());
        await expect(name).toHaveValue('Unfinished profile name');
        await expectAvatarAdvice(context.canvasElement, 'allowed');
        await expect(writes().filter(({ path }) => !path.endsWith('/preferences'))).toHaveLength(0);
      },
    );
  },
};

export const VerificationRequest: Story = {
  beforeEach: prepareApplicant,
  name: 'Apply to represent a person or organization',
  render: () => verificationStory('none'),
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await view.findByRole('combobox', { name: m.settings_verification_subject() });
  },
};

export const VerificationPending: Story = {
  beforeEach: prepareApplicant,
  name: 'Owner, verification pending',
  render: () => verificationStory('pending'),
  play: async (context) => {
    await pageReady(context);
    await within(within(context.canvasElement).getByRole('main')).findByText(
      m.settings_verification_pending({ subject: 'Haruka Aizawa' }),
    );
  },
};

export const VerificationApproved: Story = {
  beforeEach: preparePublishedApplicant,
  name: 'Owner, verification approved',
  render: () => verificationStory('approved'),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const publicLink = await view.findByRole('link', { name: m.settings_verification_check_public_identity() });
    const target = `/subjects/${demoAgentSubjects[0]!.id}/`;
    const requested = await view.findByRole('link', { name: 'Haruka Aizawa' });
    await expect(requested.getAttribute('href')).toContain(target);
    const verified = m.av_verified({ subject: 'Haruka Aizawa' });
    await expect(view.queryByText(verified)).toBeNull();
    await userEvent.click(publicLink);
    const published = await view.findByRole('link', { name: verified });
    await expect(published.getAttribute('href')).toContain(target);
    await userEvent.click(view.getByRole('link', { name: m.av_applicant_settings() }));
    await view.findByRole('link', { name: m.settings_verification_check_public_identity() });
  },
};

export const VerificationRejected: Story = {
  beforeEach: prepareApplicant,
  name: 'Owner, verification rejected',
  render: () => verificationStory('rejected'),
  play: async (context) => {
    await pageReady(context);
    await within(within(context.canvasElement).getByRole('main')).findByText(
      m.settings_verification_rejected({ reason: 'The evidence did not establish account ownership.' }),
    );
  },
};

export const VerificationRequestFiveLinks: Story = {
  beforeEach: prepareApplicant,
  name: 'Owner, verification request with five links',
  tags: ['!dev'],
  render: () => verificationStory('none'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const chooser = await view.findByRole('combobox', { name: m.settings_verification_subject() });
    await userEvent.click(chooser);
    await userEvent.paste('Lantern');
    await expect(chooser).toHaveValue('Lantern');
    await userEvent.click(
      await within(context.canvasElement.ownerDocument.body).findByRole('option', { name: /Lantern Press/ }),
    );
    await expect(view.getByRole('button', { name: m.settings_verification_submit() })).toBeEnabled();
    for (let index = 0; index < 5; index += 1)
      await view.findByRole('button', { name: m.settings_verification_add_link() }).then((button) => button.click());
    await expect(view.getAllByLabelText(m.settings_verification_link_label())).toHaveLength(5);
  },
};

export const VerificationGateClosed: Story = {
  name: 'Owner, verification unavailable',
  tags: ['!dev'],
  parameters: { admitted: ['collections'] },
  render: () => verificationStory('none', '/settings'),
  play: async (context) => {
    await settingsReady(context, false);
    await expect(
      within(within(context.canvasElement).getByRole('main')).queryByRole('heading', {
        level: 2,
        name: m.settings_verification_heading(),
      }),
    ).toBeNull();
  },
};

export const StaleVisibility: Story = {
  name: 'Owner, visibility conflict',
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const link = await view.findByRole('link', { name: /unusually long Collection title/i });
    const row = link.closest('li');
    if (!row) throw new Error('Collection row missing');
    const select = within(row).getByRole('combobox');
    await chooseVisibility(select, m.settings_privacy_private());
    await userEvent.click(within(row).getByRole('button', { name: m.settings_privacy_save_choice() }));
    await within(row).findByText(m.settings_privacy_review_title());
    await expect(within(row).queryByRole('button', { name: m.settings_privacy_reload_row() })).toBeNull();
    await expect(select).toHaveAccessibleDescription(
      [
        link.textContent,
        m.settings_privacy_current({ visibility: m.settings_privacy_public() }),
        m.rwcollectionprivacy_draft({ visibility: m.settings_privacy_private() }),
      ].join(' '),
    );
    await expect(select).toHaveTextContent(m.settings_privacy_private());
  },
  render: () => <PageStory visitor="Signed In" path="/settings#privacy" />,
};

export const SavedVisibility: Story = {
  name: 'Owner, visibility saved',
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const firstRow = (await view.findByRole('link', { name: 'Books to revisit' })).closest('li');
    if (!firstRow) throw new Error('Collection row missing');
    const select = within(firstRow).getByRole('combobox');
    await chooseVisibility(select, m.settings_privacy_unlisted());
    await userEvent.click(within(firstRow).getByRole('button', { name: m.settings_privacy_save_choice() }));
    await within(firstRow).findByText(m.settings_saved());
    await within(firstRow).findByText(m.settings_privacy_unlisted_text());
  },
  render: () => <PageStory visitor="Signed In" path="/settings#privacy" />,
};

const eveningMix = '0193ca00-0000-7000-8000-000000000106';
const eveningTitle = 'Evening reads';
let feedVisit: PageStoryContext | undefined;

function prepareRecommendations() {
  const releaseRequests = prepareStoryServerRequests();
  selectHomeFeedStory('reading');
  const releasePreferences = prepareRoutedReadingFixture(
    storyViewerId,
    readingFixture('default', {
      sidebar: {
        ...defaultSidebar,
        feedTabs: ['home', 'following'],
        feedMixes: [{ id: eveningMix, title: eveningTitle, stream: 'home' }],
        feeds: [
          {
            id: '0193ca00-0000-7000-8000-000000000109',
            title: eveningTitle,
            sources: ['books'],
            events: ['releases'],
            pinned: false,
          },
        ],
        feedTuning: [{ ...defaults(eveningMix), more: ['fiction'] }],
      },
    }),
  );
  return () => {
    releasePreferences();
    releaseRequests();
    selectHomeFeedStory('mixed', false);
  };
}

export const FeedRecommendations: Story = {
  name: 'Recommendation preferences',
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/settings#feeds"
      accountId={storyViewerId}
      prepareSessionOnEntry
      prepareFixture={prepareRecommendations}
      onReady={(visit) => {
        feedVisit = visit;
        return () => {
          if (feedVisit === visit) feedVisit = undefined;
        };
      }}
    />
  ),
};

export const TryRecommendations: Story = {
  name: 'Try a hidden Home feed from Settings, then return to its row',
  tags: ['!dev', 'interaction'],
  render: FeedRecommendations.render!,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const name = eveningTitle + ' · 1';
    const target = (status: string) => canvas.findByRole('button', { name: name + ' ' + status });
    (await target(m.feeds_tune_active())).focus();
    await userEvent.keyboard('{Enter}');
    const field = await body.findByRole('textbox', { name: m.feeds_tune_more() });
    await expect(field).toHaveValue('fiction');
    await userEvent.type(field, ', translation');
    await userEvent.click(body.getByRole('button', { name: m.feeds_tune_once() }));
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
    feedVisit!.router.history.back();
    const row = await target(m.feeds_tune_temporary());
    await waitFor(() => expect(row).toHaveFocus());
    await expect(readingPageFixture()!.calls).toHaveLength(0);
    feedVisit!.router.history.forward();
    await canvas.findByRole('button', { name, pressed: true });
    await expect(body.queryByRole('dialog')).toBeNull();
  },
};

export const RetiredRecommendation: Story = {
  name: 'Signing out closes a private recommendation preview',
  tags: ['!dev', 'interaction'],
  render: FeedRecommendations.render!,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const name = eveningTitle + ' · 1 ' + m.feeds_tune_active();
    await userEvent.click(await canvas.findByRole('button', { name }));
    const field = await body.findByRole('textbox', { name: m.feeds_tune_more() });
    await userEvent.type(field, ', drafts');
    const { queryClient } = feedVisit!;
    queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
    await waitFor(() => {
      expect(body.queryByRole('dialog')).toBeNull();
      expect(body.queryByDisplayValue('fiction, drafts')).toBeNull();
    });
    await expect(readingPageFixture()!.calls).toHaveLength(0);
  },
};

export const Display: Story = {
  name: 'Appearance and feed browsing',
  render: () => <PageStory visitor="Signed In" path="/settings#display" />,
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await view.findByRole('heading', { name: m.feed_browsing() });
    await expect(view.getByRole('button', { name: m.feed_browsing_continuous() })).toBeVisible();
    await expect(view.getByRole('button', { name: m.feed_browsing_pages() })).toBeVisible();
  },
};

export const CollectionsClosed: Story = {
  name: 'Owner, Collections closed',
  parameters: { admitted: ['personal_library', 'reading_progress'] },
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await view.findByRole('heading', { level: 1, name: m.settings_heading() });
    await selectSettingsCategory(context.canvasElement, m.settings_display_heading());
    const display = await view.findByRole('region', { name: m.shell_appearance() });
    await expect(display).toBeVisible();
    await expect(
      within(display).getByRole('button', { name: (name) => name.startsWith(m.shell_language()) }),
    ).toBeEnabled();
    await expect(within(display).getByRole('button', { name: m.shell_theme() })).toBeEnabled();
    await expect(view.getByRole('heading', { level: 2, name: m.settings_display_heading() })).toHaveAttribute(
      'id',
      'settings-display-heading',
    );
    await expect(view.queryByRole('heading', { level: 2, name: m.library_collections_heading() })).toBeNull();
    const navigation = await settingsNavigation(context.canvasElement);
    await expect(navigation.getByRole('link', { name: m.settings_display_heading() })).toHaveAttribute(
      'href',
      '#display',
    );
    await userEvent.click(navigation.getByRole('link', { name: m.settings_privacy_heading() }));
    await view.findByRole('heading', { level: 2, name: m.library_record_defaults() });
    await expect(view.queryByRole('heading', { level: 2, name: m.library_collections_heading() })).toBeNull();
  },
  render: () => <PageStory visitor="Signed In" path="/settings" />,
};

async function settingsFailureReady(context: { canvasElement: HTMLElement }, status: string, message: () => string) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  const alert = await view.findByRole('alert');
  await expect(alert).toHaveAttribute('data-response-status', status);
  await expect(alert).toHaveTextContent(message());
  await view.findByRole('button', { name: m.settings_retry() });
}

function prepareDiscussionNotifications() {
  const releaseRequests = prepareStoryServerRequests();
  const releasePreferences = prepareRoutedReadingFixture(storyViewerId);
  return () => {
    releasePreferences();
    releaseRequests();
  };
}

export const DiscussionNotifications: Story = {
  name: 'Discussion notifications',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={storyViewerId}
      credentialMode="session"
      path="/settings#notifications"
      prepareFixture={prepareDiscussionNotifications}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    await within(context.canvasElement).findByRole('switch', { name: m.settings_notification_answer_change() });
  },
};

export const NotificationSettingsDependencyUnavailable: Story = {
  name: 'Notification settings dependency unavailable',
  play: (context) => settingsFailureReady(context, '503', m.settings_unavailable_title),
  render: () => <PageStory visitor="Signed In" path="/settings?notification-state=dependency" />,
};

export const NotificationSettingsClosed: Story = {
  name: 'Notification settings closed',
  play: async (context) => {
    await settingsFailureReady(context, '403', m.settings_closed_text);
    const alert = within(within(context.canvasElement).getByRole('main')).getByRole('alert');
    await expect(alert).toHaveAttribute('data-response-code', 'platform_closed');
  },
  render: () => <PageStory visitor="Signed In" path="/settings?notification-state=closed" />,
};

export const NotificationSettingsUnavailable: Story = {
  name: 'Notification settings unavailable',
  play: (context) => settingsFailureReady(context, '500', m.settings_unavailable_title),
  render: () => <PageStory visitor="Signed In" path="/settings?notification-state=unavailable" />,
};

export const SignedOut: Story = {
  name: 'Sign-in required',
  parameters: {
    docs: {
      description: {
        story:
          'The route guard returns the sign-in address. The preview displays the redirect so it can be inspected in Storybook.',
      },
    },
  },
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await view.findByRole('heading', { level: 1, name: m.settings_heading() });
    await expect(await view.findByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/settings?from=account#notifications`)}`,
    );
    await expect(view.queryByRole('navigation')).toBeNull();
    await expect(view.queryByRole('radio')).toBeNull();
    await expect(view.queryByRole('switch')).toBeNull();
    await expect(view.queryByRole('button', { name: m.account_sign_out() })).toBeNull();
    await expect(context.canvasElement.querySelector('[name="csrf_token"]')).toBeNull();
  },
  render: () => (
    <PatternStory visitor="Signed Out" path="/settings?from=account#notifications">
      <SettingsSignInRedirect />
    </PatternStory>
  ),
};

export const PersonProfileWithAvatarAndFiveLinks: Story = {
  name: 'Person, avatar and five links',
  tags: ['!dev'],
  play: async (context) => {
    await settingsReady(context);
    await selectSettingsCategory(context.canvasElement, m.settings_profile_heading());
  },
  render: () => <PageStory visitor="Signed In" path="/settings?profile=extended" />,
};

export const OrganizationProfile: Story = {
  name: 'Organization owner',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const view = within(canvas.getByRole('main'));
    const page = within(context.canvasElement.ownerDocument.body);
    const activity = await view.findByRole('switch', { name: m.settings_public_speakers() });
    await expect(context.canvasElement.querySelector('[data-settings-panel="profile"]')).toBeNull();
    await expect(activity).not.toBeChecked();
    await userEvent.click(activity);
    await expect(activity).toBeChecked();
    await selectSettingsCategory(context.canvasElement, m.settings_search_heading());
    const review = await view.findByRole('group', { name: m.rwunsavedprefs_review() });
    const back = within(review).getByRole('link', { name: m.settings_public_activity_heading() });
    await expect(back).toHaveAttribute('href', '#public-activity');
    await expect(within(review).getAllByRole('link')).toHaveLength(1);
    const home = canvas.getByRole('link', { name: 'REZICS' });
    home.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = within(await page.findByRole('alertdialog', { name: m.rwunsavedprefs_activity_leave() }));
    await waitFor(() => expect(dialog.getByRole('button', { name: m.settings_profile_stay() })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(home).toHaveFocus());
    await expect(activity).not.toBeVisible();
    back.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(activity).toHaveFocus());
    await expect(activity).toBeChecked();
    await expect(new URL(requestForStory().url).searchParams.get('profile')).toBe('organization');
    await userEvent.click(activity);
    await expect(activity).not.toBeChecked();
    await selectSettingsCategory(context.canvasElement, m.settings_profile_heading());
    await expect(view.queryByRole('group', { name: m.rwunsavedprefs_review() })).toBeNull();
    await view.findByRole('heading', { level: 2, name: m.settings_profile_heading() });
    await selectSettingsCategory(context.canvasElement, m.settings_public_activity_heading());
    await view.findByRole('switch', { name: m.settings_public_speakers() });
    await selectSettingsCategory(context.canvasElement, m.settings_profile_heading());
  },
  render: () => <PageStory visitor="Signed In" path="/settings?profile=organization#public-activity" />,
};

export const OrganizationWithAvatarAndFiveLinks: Story = {
  name: 'Organization owner, avatar and five links',
  tags: ['!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await selectSettingsCategory(context.canvasElement, m.settings_profile_heading());
    await view.findByRole('heading', { level: 2, name: m.settings_profile_heading() });
    await selectSettingsCategory(context.canvasElement, m.settings_public_activity_heading());
    await view.findByRole('switch', { name: m.settings_public_speakers() });
    await selectSettingsCategory(context.canvasElement, m.settings_profile_heading());
    await expect((await view.findAllByRole('textbox')).length).toBeGreaterThanOrEqual(12);
  },
  render: () => <PageStory visitor="Signed In" path="/settings?profile=organization-extended" />,
};

export const AccountHandoff = { ...accountHandoff };

export const AccountIdentityAndSafety = {
  ...accountIdentityAndSafety,
  name: 'Current account safety',
  tags: ['!dev', 'interaction'],
};

export const SharedVersionRecovery = {
  ...sharedVersionRecovery,
  name: 'A newer shared Settings version cannot authorize an older Notifications review draft and uncertain commands retain exact retries',
  tags: ['!dev', 'interaction'],
};

export const PreferenceControls = {
  ...preferenceControls,
  name: 'Preference Controls',
  tags: ['interaction'],
  parameters: {
    docs: {
      description: {
        story:
          'Exercises Reading and Notice Preferences through the routed Settings page with the installed fake Kernel.',
      },
    },
  },
};

export const SavingBoundaries = {
  ...savingBoundaries,
  name: 'Saving boundaries',
  tags: ['!dev', 'interaction'],
};
