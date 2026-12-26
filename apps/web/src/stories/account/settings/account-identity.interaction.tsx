import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { openResourceDetails } from '../../support/resource-details';
import type { StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { env } from '../../../../.storybook/cloudflare-workers';
import { m } from '../../../paraglide/messages.js';
import { AccountHandoffPreview } from '../security/account-example';
import { exampleAccountId as accountId, exampleHandle } from '../../../kernel/fake/settings-account';
import { demoAgentSubjects } from '../../../kernel/agent-fixtures';
import { storyViewerId } from '../../../kernel/fake/identities';
import { officialProfileRead } from '../../../settings/ports/profile-editor';
import { PageStory, pageReady } from '../../page';
import { selectSettingsCategory } from './category-navigation';

// The native claim policy admits up to 64 ASCII characters with alphanumeric ends.
const handle = 'avery-reader-notes-from-the-western-islands-and-the-harbour-club';
type Call = { method: string; path: string; body: unknown; authorization: string | null; cache: string | null };
const calls: Call[] = [];
let unavailable = false;
let releaseRead: (() => void) | undefined;

type Story = StoryObj;

/** Keep the ordinary Settings profile recording when only the deployment and action are needed. */
export const prepareSettingsAccount = () => prepareAccountIdentity(null);

export const prepareApplicant = () => prepareAccountIdentity('haruka', false);
export const preparePublishedApplicant = () => prepareAccountIdentity('haruka', true);

function prepareAccountIdentity(name: string | null, published?: boolean) {
  const displayName = published === undefined ? 'Avery Reader' : 'Haruka Aizawa';
  const viewer = name ? accountId : storyViewerId;
  calls.length = 0;
  unavailable = false;
  releaseRead = undefined;
  const originalFetch = globalThis.fetch;
  const declaration = Object.getOwnPropertyDescriptor(env, 'AUTH_MANAGEMENT_PAGE_ROUTES');
  Object.defineProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES', {
    configurable: true,
    value: '["/account/rename"]',
  });
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== 'http://kernel.local') return originalFetch(input, init);
    const request = new Request(input, init);
    const actions = url.pathname === '/v1/viewerActions' && request.method === 'POST';
    const body: unknown = actions ? await request.clone().json() : null;
    if (name === handle)
      calls.push({
        method: request.method,
        path: url.pathname,
        body,
        authorization: request.headers.get('authorization'),
        cache: request.headers.get('cache-control'),
      });
    if (actions) {
      // The same bounded current-account discovery envelope as the native rename fixtures.
      if (JSON.stringify(body) === JSON.stringify({ resources: [{ type: 'access.account', id: viewer }] }))
        return Response.json({
          resources: [
            {
              type: 'access.account',
              id: viewer,
              viewerActions: [{ action: 'account:update', operations: ['account.update'] }],
            },
          ],
        });
    }
    if (published !== undefined && url.pathname === '/v1/accounts' && request.method === 'GET') {
      const byHandle = url.searchParams.get('handle') === name;
      if (byHandle || url.searchParams.get('ids') === viewer) {
        const person = demoAgentSubjects[0]!;
        return Response.json({
          accounts: [
            {
              id: viewer,
              displayName,
              handle: name,
              kind: 'actor',
              state: 'active',
              ...(byHandle
                ? {
                    verified: published,
                    subject: published ? { id: person.id, label: displayName, type: person.type } : null,
                  }
                : {}),
            },
          ],
          next: null,
        });
      }
    }
    if (name && url.pathname === `/v1/accounts/${viewer}/profile` && request.method === 'GET') {
      if (unavailable) {
        await new Promise<void>((resolve) => {
          releaseRead = resolve;
        });
        return Response.json(
          {
            type: 'https://rezics.com/problems/dependency_unavailable',
            title: 'Service unavailable',
            code: 'dependency_unavailable',
            retryable: true,
            request_id: 'account-identity-read',
          },
          { status: 503 },
        );
      }
      return Response.json(
        officialProfileRead({
          id: viewer,
          kind: 'actor',
          handle: name,
          displayName,
          bio: null,
          links: [],
          avatar: null,
          publicViews: { posts: true, reviews: true, collections: false, realms: false },
        }),
      );
    }
    return originalFetch(request);
  }) as typeof fetch;
  return () => {
    releaseRead?.();
    globalThis.fetch = originalFetch;
    if (declaration) Object.defineProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES', declaration);
    else Reflect.deleteProperty(env, 'AUTH_MANAGEMENT_PAGE_ROUTES');
  };
}

export const prepareSettingsHandoff = () => prepareAccountIdentity(exampleHandle);

export const accountHandoff: Story = {
  beforeEach: prepareSettingsHandoff,
  render: () => (
    <AccountHandoffPreview>
      <PageStory visitor="Signed In" accountId={accountId} path="/settings#account" prepareSessionOnEntry />
    </AccountHandoffPreview>
  ),
};

/** Runs the generated Settings route, its session gate and its real AccountRenameRegion read. */
export const accountIdentityAndSafety: Story = {
  beforeEach: () => prepareAccountIdentity(handle),
  render: () => <PageStory visitor="Signed In" accountId={accountId} path="/settings" prepareSessionOnEntry />,
  play: async (context) => {
    await context.step(
      'Default Settings Account shows its genuine recognizable current handle with readable long identity and comfortable bounded safety actions on phones',
      async () => {
        await pageReady(context);
        await selectSettingsCategory(context.canvasElement, m.settings_account_heading());
        const canvas = within(context.canvasElement);
        const region = await canvas.findByRole('region', { name: m.settings_account_heading() });
        const account = within(region);
        const identity = await account.findByText(`@${handle}`);
        const continuation = await account.findByRole('link', { name: m.settings_account_rename_continue() });
        const reload = account.getByRole('button', {
          name: m.settings_account_rename_refresh(),
        });
        await expect(identity.textContent).toBe(`@${handle}`);
        await expect(identity.compareDocumentPosition(continuation) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        await expect(identity.closest('details')).toBeNull();
        const identityStyle = getComputedStyle(identity);
        await expect(identityStyle.overflowWrap).toBe('anywhere');
        await expect(identityStyle.whiteSpace).toBe('normal');
        await expect(parseFloat(identityStyle.fontSize)).toBeGreaterThanOrEqual(16);
        await expect(identity.scrollWidth).toBeLessThanOrEqual(identity.clientWidth + 1);
        await expect(identity.getBoundingClientRect().bottom).toBeLessThanOrEqual(
          continuation.getBoundingClientRect().top,
        );
        const summary = () =>
          region.querySelector<HTMLButtonElement>(`[data-details-label="${m.lifecycle_identity_details()}"] button`)!;
        await expect(account.queryByDisplayValue(accountId)).toBeNull();
        const details = await openResourceDetails(region, m.lifecycle_identity_details());
        await expect(
          details.getByRole('button', {
            name: (label) => label.startsWith(m.resource_id_copy()) && label.endsWith(accountId),
          }),
        ).toBeVisible();
        await userEvent.keyboard('{Escape}');
        await waitFor(() => expect(summary()).toHaveFocus());

        const security = account.getByRole('link', { name: m.account_security_settings() });
        const deletion = account.getByRole('link', { name: m.settings_account_delete_continue() });
        const signOut = account.getByRole('button', { name: m.account_sign_out() });
        await expect(security.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        await expect(identity.compareDocumentPosition(security) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        await expect(identity.compareDocumentPosition(summary()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        await expect(summary().compareDocumentPosition(continuation) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        await expect(reload.compareDocumentPosition(deletion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        for (const action of [continuation, reload, security, signOut, deletion]) {
          const style = getComputedStyle(action);
          const touch = window.matchMedia('(width < 48rem), (pointer: coarse)').matches;
          await expect(parseFloat(style.minHeight)).toBeGreaterThanOrEqual(touch ? 44 : 36);
          await expect(style.maxWidth).toBe('100%');
          await expect(style.whiteSpace).toBe('normal');
          await expect(style.overflowWrap).toBe('anywhere');
          await expect(action.getBoundingClientRect().width).toBeLessThanOrEqual(region.getBoundingClientRect().width);
          await expect(action.scrollWidth).toBeLessThanOrEqual(action.clientWidth + 1);
        }
        await expect(security).toHaveAttribute('href', 'https://auth.example.test/security');
        await expect(deletion).toHaveAttribute('href', 'https://auth.example.test/account/delete');
        await expect(security.parentElement).not.toBe(deletion.parentElement);
        for (const [action, description] of [
          [security, `@${handle} ${m.settings_account_safety_text()}`],
          [signOut, m.settings_account_sign_out_text()],
          [deletion, `${m.settings_account_current({ account: '@' + handle })} ${m.settings_account_delete_text()}`],
        ] as const)
          await expect(action).toHaveAccessibleDescription(description);
        await expect(account.getByText(m.rwsafetymenu_forward())).toBeVisible();
        await expect(account.getByText(m.rwsafetymenu_confirm())).toBeVisible();
        await expect(continuation).toHaveAccessibleDescription(
          `@${handle} ${m.rwsafetymenu_forward()} ${m.rwsafetymenu_confirm()}`,
        );
        const currentReads = () =>
          calls.filter(({ path }) => path.endsWith('/profile') || path === '/v1/viewerActions');
        await expect(currentReads()).toHaveLength(2);
        await expect(currentReads().find(({ path }) => path === '/v1/viewerActions')?.body).toEqual({
          resources: [{ type: 'access.account', id: accountId }],
        });
        for (const read of currentReads()) {
          await expect(read.authorization).toBe('Bearer recorded-story-token');
          await expect(read.cache).toBe('no-store');
        }
        const commands = () => calls.filter(({ method, path }) => method !== 'GET' && path !== '/v1/viewerActions');
        await expect(commands()).toHaveLength(0);
        await expect(calls.some(({ path }) => path === '/v1/accounts')).toBe(false);
        await expect(continuation).toHaveAttribute('href', 'https://auth.example.test/account/rename');
        await expect(continuation).toHaveAttribute('referrerpolicy', 'no-referrer');
        const beforeNavigation = [...calls];
        let destination: string | undefined;
        continuation.addEventListener(
          'click',
          (event) => {
            event.preventDefault(); // Keep the real external document link inside this recorded preview.
            destination = (event.currentTarget as HTMLAnchorElement).href;
          },
          { once: true },
        );
        await userEvent.click(continuation);
        await expect(destination).toBe('https://auth.example.test/account/rename');
        await expect(calls).toEqual(beforeNavigation);
        await expect(within(document.body).queryByRole('alertdialog')).toBeNull();
        const form = signOut.closest('form')!;
        await expect(form).toHaveAttribute('method', 'post');
        await expect(form).toHaveAttribute('action', '/auth/sign-out');
        await expect(form.querySelector('[name="csrf_token"]')).toHaveValue('story-csrf-token');
        await expect(signOut).toBeEnabled();

        unavailable = true;
        await userEvent.click(reload);
        await waitFor(() => expect(typeof releaseRead).toBe('function'));
        await expect(reload).toBeDisabled();
        await expect(account.getByText(m.rwsafetymenu_loading())).toBeVisible();
        await expect(account.queryByText(m.rwsafetymenu_forward())).toBeNull();
        await expect(account.queryByText(m.rwsafetymenu_confirm())).toBeNull();
        await expect(security).toBeVisible();
        await expect(signOut).toBeEnabled();
        await expect(region).not.toHaveTextContent(`@${handle}`);
        await expect(account.getByText(shortenIdentifier(accountId))).toBeVisible();
        await expect(account.queryByRole('link', { name: m.settings_account_rename_continue() })).toBeNull();
        releaseRead!();
        await account.findByText(m.settings_account_rename_failed());
        await expect(reload).toHaveAccessibleDescription(m.settings_account_rename_failed());
        await expect(region).not.toHaveTextContent(`@${handle}`);
        await expect(account.queryByRole('link', { name: m.settings_account_rename_continue() })).toBeNull();
        await expect(currentReads()).toHaveLength(4);
        await expect(commands()).toHaveLength(0);
        unavailable = false;
        reload.focus();
        await userEvent.keyboard('{Enter}');
        await account.findByText(`@${handle}`);
        await waitFor(() =>
          expect(account.getByRole('link', { name: m.settings_account_rename_continue() })).toHaveFocus(),
        );
        await expect(currentReads()).toHaveLength(6);
        await expect(commands()).toHaveLength(0);
      },
    );
  },
};
