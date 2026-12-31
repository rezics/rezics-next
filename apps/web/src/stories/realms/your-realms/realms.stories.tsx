import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@rezics/ui/shadcn/button';
import { useQueryClient } from '@tanstack/react-query';
import { isRedirect, useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareMyRealmsFailure } from '../../../kernel/fake/my-realms';
import { interfaceCursors, interfaceRealmId, interfaceRealmTitle } from '../../../kernel/fake/realm-home-interface';
import myRealmsRecording from '../../../kernel/recorded/my-realms.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { requirePrivatePageAccess } from '../../../session/guard';
import { PageStory, pageReady, PatternStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Realms/Your Realms/Realm List',
  id: 'pages-community-realms',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function mainView(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  await view.findByRole('heading', { level: 1 });
  return view;
}

type MainView = Awaited<ReturnType<typeof mainView>>;

async function firstRealmLink(view: MainView) {
  const realm = myRealmsRecording.items[0];
  if (!realm) throw new Error('The recorded Realms page has no Realm.');
  const name = new RegExp(`^${realm.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}$`, 'u');
  const heading = await view.findByRole('heading', { level: 2, name });
  await expect(heading).toBeVisible();
  const links = await view.findAllByRole('link', { name });
  await expect(links).toHaveLength(1);
  const link = links[0];
  if (!link) throw new Error('The recorded Realm should have one primary link.');
  await expect(link).toHaveAttribute('href', `/${getLocale()}/realms/${encodeURIComponent(realm.realmId)}`);
  return link;
}

/** The signed-in person's first Realm is listed with a link. */
async function listed(context: { canvasElement: HTMLElement }) {
  const view = await mainView(context);
  const link = await firstRealmLink(view);
  await userEvent.hover(link);
  link.closest('[data-slot="list-row"]')?.setAttribute('data-overlay', 'visible');
}

async function shellNavigation(context: { canvasElement: HTMLElement }) {
  const phone = window.matchMedia('(max-width: 767px)').matches;
  const label = phone ? m.shell_phone_tabs() : m.shell_navigation();
  const navigation = await within(context.canvasElement).findByRole('navigation', { name: label });
  const home = await within(navigation).findByRole('link', { name: m.nav_home() });
  await expect(home).toHaveAttribute('href', `/${getLocale()}`);
  await expect(home).toHaveAttribute('aria-current', 'page');
}

export const SignedIn: Story = {
  name: 'Signed In',
  play: listed,
  render: () => <PageStory visitor="Signed In" path="/realms" />,
};

const later = `/realms?cursor=${interfaceCursors.member}`;
let active: PageStoryContext | undefined;
function observe(context: PageStoryContext) {
  active = context;
  return () => {
    if (active === context) active = undefined;
  };
}
const reader = { visitor: 'Signed In', credentialMode: 'session', onReady: observe } as const;

// The private guard leaves the document. Stop at its real redirect and simulate only the sign-in round trip.
function SignInHandoff({ resume }: { resume: (path: string) => void }) {
  const queryClient = useQueryClient();
  const publicHref = useLocation({ select: (location) => location.publicHref });
  const [href, setHref] = useState<string>();
  const [error, setError] = useState<Error>();
  useEffect(() => {
    let current = true;
    void requirePrivatePageAccess({ context: { queryClient }, location: { publicHref } }).then(
      () => {
        if (current) setError(new Error('The signed-out reader was admitted to My Realms.'));
      },
      (failure: unknown) => {
        if (!current) return;
        if (isRedirect(failure) && failure.status === 302 && failure.options.reloadDocument && failure.options.href)
          setHref(failure.options.href);
        else setError(new Error('Expected a document redirect to sign-in.', { cause: failure }));
      },
    );
    return () => {
      current = false;
    };
  }, [publicHref, queryClient]);
  if (error) throw error;
  if (!href) return null;
  const destination = new URL(href, location.origin).searchParams.get('return_to');
  if (!destination) throw new Error('Missing My Realms return address.');
  return (
    <main className="mx-auto max-w-prose space-y-4 p-6 wrap-anywhere">
      <h1>{m.realms_heading()}</h1>
      <p>Storybook stops at the sign-in redirect.</p>
      <code className="block">{href}</code>
      <Button onClick={() => resume(destination)}>Simulate sign-in</Button>
    </main>
  );
}

function ReturningReader() {
  const [destination, resume] = useState<string>();
  if (destination) return <PageStory {...reader} path={destination} />;
  return (
    <PatternStory visitor="Signed Out" path={`${later}#main-content`}>
      <SignInHandoff resume={resume} />
    </PatternStory>
  );
}

export const LostSession: Story = {
  render: () => <ReturningReader />,
  play: async ({ canvas }) => {
    const resume = await canvas.findByRole('button', { name: 'Simulate sign-in' });
    const destination = `/${getLocale()}${later}`;
    await expect(canvas.getByText(`/auth/sign-in?return_to=${encodeURIComponent(destination)}`)).toBeVisible();
    await expect(canvas.queryByRole('article')).toBeNull();
    resume.focus();
    await userEvent.keyboard('{Enter}');
    const row = within(await canvas.findByRole('article', { name: interfaceRealmTitle }));
    await expect(row.getByRole('link', { name: interfaceRealmTitle })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${interfaceRealmId}`,
    );
    await expect(active?.router.state.location.publicHref).toBe(destination);
  },
};

const firstFailure = () => prepareMyRealmsFailure('first');
const laterFailure = () => prepareMyRealmsFailure('continuation');

async function failedWindow(canvasElement: HTMLElement, path: '/realms' | typeof later) {
  const canvas = within(canvasElement);
  const retry = await canvas.findByRole('button', { name: m.status_retry() });
  await expect(retry).toBeEnabled();
  await expect(canvas.queryByRole('article')).toBeNull();
  await expect(canvas.queryByText(m.realms_empty())).toBeNull();
  await expect(active?.router.state.location.publicHref).toBe(`/${getLocale()}${path}`);
  if (path === later) {
    const restart = canvas.getByRole('link', { name: m.realms_first_page() });
    await expect(restart).toHaveAttribute('href', `/${getLocale()}/realms`);
    return restart;
  }
  await expect(canvas.queryByRole('link', { name: m.realms_first_page() })).toBeNull();
  return retry;
}

export const FirstPageUnavailable = {
  render: () => <PageStory {...reader} path="/realms" prepareFixture={firstFailure} />,
  play: async ({ canvasElement }) => {
    await failedWindow(canvasElement, '/realms');
  },
} satisfies Story;

export const RetryFirstPage: Story = {
  tags: ['!dev', 'interaction'],
  render: FirstPageUnavailable.render,
  play: async ({ canvasElement }) => {
    const retry = await failedWindow(canvasElement, '/realms');
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await firstRealmLink(await mainView({ canvasElement }));
    await expect(active?.router.state.location.publicHref).toBe(`/${getLocale()}/realms`);
  },
};

export const ContinuationUnavailable: Story = {
  render: () => <PageStory {...reader} path={later} prepareFixture={laterFailure} />,
  play: async ({ canvasElement }) => {
    await failedWindow(canvasElement, later);
  },
};

export const RestartAfterContinuation: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory {...reader} path="/realms" prepareFixture={laterFailure} />,
  play: async ({ canvasElement }) => {
    const view = await mainView({ canvasElement });
    await firstRealmLink(view);
    const next = view.getByRole('link', { name: visitedPageName('next') });
    await expect(next).toHaveAttribute('href', `/${getLocale()}${later}`);
    next.focus();
    await userEvent.keyboard('{Enter}');
    const restart = await failedWindow(canvasElement, later);
    restart.focus();
    await userEvent.keyboard('{Enter}');
    const restored = await mainView({ canvasElement });
    await firstRealmLink(restored);
    await expect(active?.router.state.location.publicHref).toBe(`/${getLocale()}/realms`);
    await expect(restored.queryByRole('link', { name: visitedPageName('previous') })).toBeNull();
    await expect(restored.getByRole('link', { name: visitedPageName('next') })).toHaveAttribute(
      'href',
      `/${getLocale()}${later}`,
    );
  },
};

/** A keyboard user opens Account and follows the private membership link to their recorded Realm list. */
export const AccountMenuNavigation: Story = {
  name: 'Account menu to My Realms',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await shellNavigation(context);
    const phone = window.matchMedia('(max-width: 767px)').matches;
    const menuName = phone ? m.shell_you() : m.account_menu();
    const trigger = await canvas.findByRole('button', { name: menuName });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await within(document.body).findByRole('dialog', { name: menuName });
    const link = await within(menu).findByRole('link', { name: m.realms_heading() });
    await expect(link).toBeVisible();
    link.focus();
    await expect(link).toHaveAttribute('href', `/${getLocale()}/realms`);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(menu).not.toBeVisible());
    await waitFor(() => expect(canvas.getByRole('heading', { level: 1, name: m.realms_heading() })).toBeVisible());
    await waitFor(() => expect(trigger).toHaveFocus());
    await firstRealmLink(within(await canvas.findByRole('main')));
  },
  render: () => <PageStory visitor="Signed In" path="/" />,
};
