import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  prepareStoryServerRequests,
  prepareStorySessionReads,
  setStoryRequestContext,
  storySessionCsrfToken,
} from '../../../../.storybook/react-start';
import { exampleAccountId, exampleHandle } from '../../../kernel/fake/settings-account';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { prepareSettingsAccount, prepareSettingsHandoff } from './account-identity.interaction';
import { selectSettingsCategory } from './category-navigation';

const meta = {
  title: 'Account/Settings/Installed Settings Recovery',
  id: 'pages-account-settings-installed-recovery',
  tags: ['interaction'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepareUnavailableSession() {
  let failed = false;
  return prepareStorySessionReads(() => {
    if (failed) return;
    failed = true;
    throw new Error('Synthetic session worker unavailable');
  });
}

export const RetryInitialSession: Story = {
  beforeEach: prepareSettingsAccount,
  render: () => <PageStory visitor="Signed In" path="/settings#account" prepareFixture={prepareUnavailableSession} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const unavailable = await main.findByRole('heading', { name: m.dependency_unavailable_heading() });
    await expect(main.queryByRole('button', { name: m.account_sign_out() })).toBeNull();
    await userEvent.click(main.getByRole('button', { name: m.status_retry() }));
    const account = within(await main.findByRole('region', { name: m.settings_account_heading() }));
    await expect(account.getByRole('button', { name: m.account_sign_out() })).toBeEnabled();
    await expect(unavailable).not.toBeInTheDocument();
  },
};

type SignOutPost = { path: string; method: string; csrf: FormDataEntryValue | null };
type SignOutAttempt = { posts: SignOutPost[]; sessionReads: number };
const signOutAttempts = new WeakMap<HTMLFormElement, SignOutAttempt>();

function prepareUnconfirmedSignOut(sessionEnds = false) {
  const settingsUrl = `/${getLocale()}/settings#account`;
  let attempt: SignOutAttempt | undefined;
  const releaseRequests = prepareStoryServerRequests();
  const releaseSession = prepareStorySessionReads(() => {
    if (attempt) attempt.sessionReads += 1;
  });
  const submit = HTMLFormElement.prototype.submit;
  function capture(this: HTMLFormElement) {
    const url = new URL(this.action);
    if (url.origin !== window.location.origin || url.pathname !== '/auth/sign-out') return submit.call(this);
    attempt = signOutAttempts.get(this) ?? { posts: [], sessionReads: 0 };
    attempt.posts.push({ path: url.pathname, method: this.method, csrf: new FormData(this).get('csrf_token') });
    signOutAttempts.set(this, attempt);
    // Only the next request sees the change. The mounted page still needs its explicit session read.
    if (sessionEnds) setStoryRequestContext({ visitor: 'Signed Out', url: settingsUrl });
  }
  HTMLFormElement.prototype.submit = capture;
  return () => {
    if (HTMLFormElement.prototype.submit === capture) HTMLFormElement.prototype.submit = submit;
    releaseSession();
    releaseRequests();
    if (sessionEnds) setStoryRequestContext({ visitor: 'Signed In', accountId: exampleAccountId, url: settingsUrl });
  };
}

function prepareEndedSession() {
  return prepareUnconfirmedSignOut(true);
}

function AccountReview({ sessionEnds = false }: { sessionEnds?: boolean }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={exampleAccountId}
      path="/settings#account"
      prepareSessionOnEntry
      prepareFixture={sessionEnds ? prepareEndedSession : prepareUnconfirmedSignOut}
    />
  );
}

async function reviewSignOut(account: ReturnType<typeof within>, signOut: HTMLButtonElement) {
  await expect(await account.findByText(`@${exampleHandle}`)).toBeVisible();
  const form = signOut.form;
  if (!form) throw new Error('Settings sign out must belong to the installed form');
  await userEvent.click(signOut);
  await expect(await account.findByText(m.settings_account_sign_out_uncertain())).toBeVisible();
  await expect(signOut).toBeDisabled();
  const attempt = signOutAttempts.get(form);
  if (!attempt) throw new Error('Settings did not prepare a document sign-out POST');
  await expect(attempt.posts).toEqual([{ path: '/auth/sign-out', method: 'post', csrf: storySessionCsrfToken() }]);
  const sessionReads = attempt.sessionReads;
  await userEvent.click(account.getByRole('button', { name: `${m.settings_reload()}: ${m.account_sign_out()}` }));
  return { attempt, sessionReads };
}

export const ReviewSessionAfterSignOutPost: Story = {
  beforeEach: prepareSettingsHandoff,
  parameters: {
    docs: {
      description: {
        story: 'The Settings form prepares a document POST. The preview captures it without leaving the iframe.',
      },
    },
  },
  render: () => <AccountReview />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const account = within(await main.findByRole('region', { name: m.settings_account_heading() }));
    const signOut = account.getByRole<HTMLButtonElement>('button', { name: m.account_sign_out() });
    await expect(signOut).toBeEnabled();
    await selectSettingsCategory(canvasElement, m.settings_reading_heading());
    await expect(signOut).not.toBeVisible();
    await selectSettingsCategory(canvasElement, m.settings_account_heading(), 'keyboard');
    await expect(account.getByRole('button', { name: m.account_sign_out() })).toBe(signOut);
    await waitFor(() =>
      expect(account.getByRole('heading', { level: 2, name: m.settings_account_heading() })).toHaveFocus(),
    );
    const { attempt, sessionReads } = await reviewSignOut(account, signOut);
    await waitFor(() => expect(attempt.sessionReads).toBeGreaterThan(sessionReads));
    await waitFor(() => expect(signOut).toBeEnabled());
    await expect(attempt.posts).toHaveLength(1);
    await expect(account.queryByText(m.settings_account_sign_out_uncertain())).toBeNull();
  },
};

export const SessionEndedAfterSignOutPost: Story = {
  beforeEach: prepareSettingsHandoff,
  parameters: {
    docs: {
      description: {
        story: 'The preview intercepts the form submission. Reload finds no session and returns to the sign-in choice.',
      },
    },
  },
  render: () => <AccountReview sessionEnds />,
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    const view = within(main);
    const account = within(await view.findByRole('region', { name: m.settings_account_heading() }));
    const signOut = account.getByRole<HTMLButtonElement>('button', { name: m.account_sign_out() });
    const { attempt } = await reviewSignOut(account, signOut);

    await expect(await view.findByText(m.settings_account_sign_in_text())).toBeVisible();
    await expect(view.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/settings#account`)}`,
    );
    await expect(view.queryByText(m.settings_account_sign_out_uncertain())).toBeNull();
    await expect(
      main.querySelector('[data-slot="settings-viewer"], [data-settings-panel], [name="csrf_token"]'),
    ).toBeNull();
    await expect(signOut).not.toBeInTheDocument();
    await expect(main).not.toHaveTextContent(`@${exampleHandle}`);
    await expect(view.getByRole('button', { name: m.shell_theme() })).toBeEnabled();
    await expect(view.getByRole('switch', { name: m.search_text_operators() })).toBeEnabled();
    await expect(attempt.posts).toHaveLength(1);
  },
};
