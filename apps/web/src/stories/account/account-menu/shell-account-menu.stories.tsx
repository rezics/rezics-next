import type { Meta, StoryObj } from '@storybook/react-vite';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { MenuIdentity } from '../../../shell/account-menu-identity';
import { LocaleNavigationProvider } from '../../../shell/locale-navigation/provider';
import { AccountMenu } from '../../../shell/shell';
import { productName } from '../../../shell/product-navigation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';
import accountRecording from '../../../kernel/recorded/accounts.json';
import { sessionQuery } from '../../../session/query';

const { id, displayName: name, handle } = accountRecording.accounts[0]!;
const member = { id, name, handle };
const trusted = fn(async () => 'https://auth.example.test/oidc');
const unresolved = fn(() => new Promise<string>(() => {}));
const missing = fn(async () => '');
const rejected = fn(async (): Promise<string> => {
  throw new Error('configuration unavailable');
});

type MenuExample = { readIssuer: () => Promise<string>; account?: MenuIdentity };
function Connected({ readIssuer, account }: MenuExample) {
  const client = useQueryClient();
  useState(() => {
    client.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      csrfToken: 'story-csrf-token',
      subject: member.id,
    });
  });
  return (
    <div className="max-w-sm p-4">
      <AccountMenu
        session="signed-in"
        csrfToken="story-csrf-token"
        readIssuer={readIssuer}
        {...(account ? { readIdentity: async () => account } : {})}
        phone={window.matchMedia('(max-width: 767px)').matches}
      />
    </div>
  );
}

function Example(props: MenuExample) {
  return (
    <PatternStory visitor="Signed In" accountId={member.id}>
      <LocaleNavigationProvider>
        <Connected {...props} />
      </LocaleNavigationProvider>
    </PatternStory>
  );
}

async function open({ canvasElement }: { canvasElement: HTMLElement }) {
  const phone = window.matchMedia('(max-width: 767px)').matches;
  await userEvent.click(
    await within(canvasElement).findByRole('button', {
      name: phone ? m.shell_you() : m.account_menu(),
    }),
  );
  return within(
    await within(document.body).findByRole('dialog', {
      name: phone ? m.shell_you() : m.account_menu(),
    }),
  );
}

async function unavailable(context: { canvasElement: HTMLElement }) {
  const menu = await open(context);
  const security = await menu.findByRole('link', { name: m.account_security_unavailable() });
  await expect(security).toHaveAttribute('aria-disabled', 'true');
  await expect(security).not.toHaveAttribute('href');
  await expect(menu.getByRole('button', { name: m.account_sign_out() })).toBeEnabled();
}

const meta = {
  title: 'Account/Account Menu/Shell Account Menu',
  tags: ['api-owner'],
  id: 'patterns-account-shell-account-menu',
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const TrustedIssuer: Story = {
  render: () => <Example readIssuer={trusted} />,
  play: async (context) => {
    const menu = await open(context);
    await waitFor(() => expect(menu.getByText(member.name)).toBeVisible());
    await expect(menu.getByText('@' + member.handle)).toBeVisible();
    await expect(await menu.findByRole('link', { name: m.account_security_settings() })).toHaveAttribute(
      'href',
      'https://auth.example.test/security',
    );
    await expect(menu.getByRole('link', { name: m.av_accounts() })).toHaveAttribute('href', `/${getLocale()}/accounts`);
    await expect(menu.getByRole('link', { name: productName('studio', getLocale()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/studio`,
    );
    await expect(await menu.findByRole('link', { name: m.nav_drafts() })).toHaveAttribute(
      'href',
      `/${getLocale()}/drafts`,
    );
    await userEvent.click(menu.getByText(m.shell_account_tools()));
    await expect(menu.getByRole('link', { name: m.staff_tools_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/platform/staff`,
    );
    await userEvent.click(menu.getByText(m.shell_account_tools()));
    for (const [label, path] of [
      [m.library_nav_collections(), 'collections'],
      [m.library_nav_following(), 'following'],
    ] as const) {
      await expect(await menu.findByRole('link', { name: label })).toHaveAttribute(
        'href',
        `/${getLocale()}/library/${path}`,
      );
    }
    const signOut = menu.getByRole('button', { name: m.account_sign_out() }).closest('form')!;
    await expect(signOut).toHaveAttribute('action', '/auth/sign-out');
    await expect(signOut.querySelector('[name="csrf_token"]')).toHaveValue('story-csrf-token');
  },
};
export const UnresolvedIssuer: Story = {
  beforeEach: () => {
    unresolved.mockClear();
  },
  render: () => <Example readIssuer={unresolved} account={{ ...member, name: null }} />,
  play: async (context) => {
    await expect(unresolved).not.toHaveBeenCalled();
    const menu = await open(context);
    await waitFor(() => expect(unresolved).toHaveBeenCalledTimes(1));
    await expect(menu.getByText(m.account_security_settings())).toHaveAttribute('aria-busy', 'true');
    await expect(menu.queryByRole('link', { name: m.account_security_settings() })).toBeNull();
    await expect(menu.getByRole('button', { name: m.account_sign_out() })).toBeEnabled();
  },
};
export const MissingIssuer: Story = {
  render: () => (
    <Example
      readIssuer={missing}
      account={{ ...member, name: 'Alexandra Chen-Rivera', handle: 'alexandra_chen_rivera' }}
    />
  ),
  play: unavailable,
};
export const RejectedIssuer: Story = {
  render: () => <Example readIssuer={rejected} account={{ ...member, id: '0193b000-0000-7000-8000-000000000012' }} />,
  play: unavailable,
};
