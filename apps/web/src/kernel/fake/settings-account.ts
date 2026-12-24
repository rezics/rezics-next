import type { AccountRenameFailure } from '../../settings/account-rename-data';
import type { AccountSafetyProps } from '../../settings/account-safety';
import { securityHrefFromIssuer } from '../../settings/account-safety-links';
import { accountRenameNavigation } from '../../settings/adapters/accounts';
import { settingsSections } from '../../settings/sections-navigation';

export type AccountSafetyExample =
  | 'ready'
  | 'missing-issuer'
  | 'signed-out'
  | 'missing-csrf'
  | 'handleless'
  | 'unavailable'
  | 'denied'
  | 'rate-limit'
  | 'service-wait'
  | 'deployment'
  | 'loading';

export const exampleAccountId = '019a0000-0000-7000-8000-000000000002';
export const exampleHandle = 'avery-reader';

/** Interface examples only: these do not perform or authorize an account operation. */
export type SettingsAccountExampleProps =
  | Extract<AccountSafetyProps, { state: 'signed-in' }>
  | Omit<Extract<AccountSafetyProps, { state: 'signed-out' }>, 'SignInPrompt'>;

export function settingsAccountExample(
  example: AccountSafetyExample,
  onReload: () => void,
): SettingsAccountExampleProps {
  if (example === 'signed-out') return { state: 'signed-out', returnTo: '/settings#account' };
  const deployment = {
    AUTH_ISSUER: 'https://auth.example.test',
    ...(example === 'deployment' ? {} : { AUTH_MANAGEMENT_PAGE_ROUTES: '["/account/rename"]' }),
  };
  const profile = {
    accountId: exampleAccountId,
    handle: example === 'handleless' ? null : exampleHandle,
    available: example === 'ready' || example === 'handleless' || example === 'deployment',
  };
  const renameAccount = ['missing-csrf', 'missing-issuer', 'loading', 'service-wait'].includes(example)
    ? null
    : accountRenameNavigation(deployment, profile);
  const failures: Partial<Record<AccountSafetyExample, AccountRenameFailure[]>> = {
    denied: [{ kind: 'denied', status: 403, code: 'forbidden' }],
    'rate-limit': [{ kind: 'failed', status: 429, code: 'rate_limited', retryAfter: '60' }],
    'service-wait': [{ kind: 'failed', status: 503, code: 'dependency_unavailable', retryAfter: '60' }],
  };
  const failure = failures[example];
  return {
    state: 'signed-in',
    accountId: exampleAccountId,
    renameAccount,
    ...(!renameAccount?.href && example !== 'missing-csrf' && example !== 'missing-issuer'
      ? { renameRead: { loading: example === 'loading', reload: onReload, ...(failure ? { failures: failure } : {}) } }
      : {}),
    securityHref: securityHrefFromIssuer(example === 'missing-issuer' ? undefined : 'https://auth.example.test'),
    csrfToken: example === 'missing-csrf' ? null : 'AAAAAAAAAAAAAAAAAAAAAA',
    onReload,
  };
}

export function settingsNavigationExample(state: 'ready' | 'closed' | 'preparing' | 'unavailable' = 'ready') {
  return settingsSections({
    notifications: state === 'ready',
    collections: state === 'ready',
    verification: state === 'ready',
    readingState: state === 'ready' ? undefined : state,
  });
}
