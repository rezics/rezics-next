import {
  DEVICE_AUTHORIZATION_CLIENT_ID,
  PERSONAL_AGENT_CLIENT_ID,
  PERSONAL_AGENT_NAME,
  type SecurityPageSession,
} from '@rezics/auth-contract';
import { useRef } from 'react';
import { SecurityPage } from '../../../routes/security';
import { PasskeyEnrollmentView } from '../../../passkey-enrollment-view';
import { m } from '../../../paraglide/messages.js';
import { initial, otherSessionsInitial } from './fixtures';
import { comparisonScopes, diagnosticsRequest, launcherName } from './device-authorization.fixture';
import type { AccountIdentitySource } from '../../../account-identity';
import type { SecuritySource } from '../../../security-reconciliation';
import type { SocialTransport } from '../../../security-social';
import type { AuthenticatorTransport } from '../../../security-authenticator';
import {
  AuthStory,
  storyAccount,
  populatedInventory,
  emptyInventory,
  unavailableInventory,
  deniedInventory,
  preparingInventory,
  button,
  fill,
  waitFor,
} from '../../support/auth-story';

export default {
  title: 'Account/Security/Account Security',
  id: 'pages-account-account-security',
};
// Presentation of the closed native email projection; no verification claim.
const identitySource: AccountIdentitySource = async () => ({
  kind: 'ready',
  accountId: storyAccount,
  email: '读者.長いメールアドレス.reading-companion@example.test',
});
const unavailableIdentity: AccountIdentitySource = async () => ({ kind: 'unavailable' });
export const Owner = {
  globals: { visitor: 'member' },
  render: () => (
    <AuthStory>
      <SecurityPage
        identitySource={identitySource}
        initial={otherSessionsInitial}
        inventorySource={populatedInventory}
        securitySource={{
          revokeAll: async () => Response.json({}),
          revokeOthers: async () => ({ kind: 'accepted', revokedCount: 1 }),
          readOtherSessions: async () => ({ kind: 'ready', page: initial.page! }),
          social: {
            read: async () => ({ providers: ['google', 'github', 'microsoft', 'discord', 'x'], linked: ['github'] }),
            change: async () => 'step-up',
            start: async () => 'step-up',
          },
          authenticator: authenticatorSetup,
          emailChange: async ({ action }) => (action === 'status' ? { kind: 'idle' } : { kind: 'unknown' }),
          read: async () => ({ kind: 'unavailable' }),
          act: async () => ({ kind: 'unknown' }),
        }}
      />
    </AuthStory>
  ),
};
function InterruptedEmailChange() {
  const requested = useRef(false);
  const operation = '20261201-0000-4000-8000-000000000001';
  return (
    <AuthStory>
      <SecurityPage
        identitySource={identitySource}
        initial={initial}
        inventorySource={emptyInventory}
        securitySource={{
          act: async () => ({ kind: 'failure' }),
          read: async () => ({ kind: 'unavailable' }),
          emailChange: async (request) => {
            if (request.action === 'prove') {
              requested.current = true;
              return { kind: 'unknown' };
            }
            if (request.action !== 'status' || (requested.current && request.operationId !== operation))
              return { kind: 'unavailable' };
            return {
              kind: 'pending',
              operation_id: operation,
              current_email: 'reader@example.test',
              new_email: 'desk@example.test',
              current_confirmed: true,
              new_confirmed: requested.current,
              expires_at: '2027-04-20T12:00:00Z',
            };
          },
        }}
      />
    </AuthStory>
  );
}

export const InterruptedMailboxProof = {
  render: () => <InterruptedEmailChange />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_security_email_change_begin()))).click();
    fill(
      await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#security-email-change-new-code')),
      'c'.repeat(43),
    );
    (await waitFor(() => button(canvasElement, m.auth_security_email_change_check_code()))).click();
    await waitFor(() => button(canvasElement, m.auth_security_email_change_review()));
    await waitFor(() => canvasElement.textContent?.includes(m.auth_security_email_change_unknown()));
  },
};

function DeviceConnectionsExample({ library = false }: { library?: boolean }) {
  const rows = useRef<SecurityPageSession[]>([
    otherSessionsInitial.page.sessions.rows[0]!,
    ...(library ? ['a'] : ['a', 'b']).map((letter): SecurityPageSession => ({
      id: `4ae9c813-6d9c-45b2-${letter}6e9-b5a16197990c`,
      client_id: library ? DEVICE_AUTHORIZATION_CLIENT_ID : PERSONAL_AGENT_CLIENT_ID,
      client_display_name: library ? launcherName : PERSONAL_AGENT_NAME,
      current: false,
      created_at: '2026-10-30T09:30:00Z',
      expires_at: '2026-11-29T09:30:00Z',
      device: library
        ? { name: diagnosticsRequest.deviceName, scopes: [...diagnosticsRequest.scopes] }
        : {
            name: 'Reading desk',
            scopes: [...comparisonScopes],
            lifetime: 'extended',
          },
      user_agent: null,
      revoke: 'allowed',
    })),
  ]);
  const snapshot = () => ({
    ...otherSessionsInitial.page,
    sessions: { ...otherSessionsInitial.page.sessions, rows: rows.current },
  });
  return (
    <AuthStory
      onReduceDevice={(id, scopes) => {
        if (!rows.current.some((row) => row.id === id && row.device)) return false;
        rows.current = rows.current.map((row) =>
          row.id === id && row.device ? { ...row, device: { ...row.device, scopes } } : row,
        );
        return true;
      }}
    >
      <SecurityPage
        identitySource={identitySource}
        initial={{ ...otherSessionsInitial, sessions: rows.current, page: snapshot() }}
        inventorySource={emptyInventory}
        securitySource={{
          act: async (target) => {
            if (target.kind !== 'session' || !rows.current.some((row) => row.id === target.id && row.device))
              return { kind: 'failure' };
            rows.current = rows.current.filter((row) => row.id !== target.id);
            return { kind: 'accepted' };
          },
          read: async (target) => ({
            kind: 'ready',
            sessions: rows.current,
            passkeys: null,
            page: snapshot(),
            presence: rows.current.some((row) => row.id === target.id) ? 'present' : 'absent',
          }),
        }}
      />
    </AuthStory>
  );
}

export const PersonalAgentConnections = {
  render: () => <DeviceConnectionsExample />,
};

export const GameDiagnosticsConnection = {
  name: 'Manage game diagnostics and extension reports separately',
  render: () => <DeviceConnectionsExample library />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const toggle = await waitFor(() => button(canvasElement, m.auth_inventory_permissions({ count: 2 })));
    toggle.click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_device_launcher_observe_detail()));
    await waitFor(() => canvasElement.textContent?.includes(m.auth_device_launcher_report_detail()));
  },
};

function ProviderRemovalExample() {
  const linked = useRef(true);
  const social: SocialTransport = {
    read: async () => ({ providers: ['google', 'github'], linked: linked.current ? ['github'] : [] }),
    start: async () => 'denied',
    change: async () => {
      linked.current = false;
      return 'unlinked';
    },
  };
  return (
    <AuthStory>
      <SecurityPage
        initial={otherSessionsInitial}
        identitySource={identitySource}
        inventorySource={emptyInventory}
        securitySource={{
          social,
          readOtherSessions: async () => ({ kind: 'ready', page: initial.page! }),
          read: async () => ({ kind: 'unavailable' }),
          act: async () => ({ kind: 'unknown' }),
        }}
      />
    </AuthStory>
  );
}

export const ProviderRemoval = { render: () => <ProviderRemovalExample /> };

export const SignOutEverywhereInterrupted = {
  render: () => (
    <AuthStory>
      <SecurityPage
        identitySource={identitySource}
        initial={otherSessionsInitial}
        inventorySource={emptyInventory}
        securitySource={{
          revokeAll: async () => {
            throw new TypeError('No acknowledgement');
          },
          load: async () => ({ kind: 'signed-out' }),
          read: async () => ({ kind: 'signed-out' }),
          act: async () => ({ kind: 'unknown' }),
        }}
      />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_security_all_sessions()))).click();
    await waitFor(() => canvasElement.querySelector('[role="dialog"]'));
  },
};
export const NextInventoryPage = {
  tags: ['!dev', 'interaction'],
  render: Owner.render,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const next = await waitFor(() => button(canvasElement, m.auth_inventory_next()));
    next.click();
    await waitFor(() => button(canvasElement, m.auth_inventory_previous()));
  },
};
export const PasswordReview = {
  render: () => (
    <AuthStory>
      <SecurityPage identitySource={identitySource} initial={initial} inventorySource={populatedInventory} />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const next = canvasElement.querySelector<HTMLInputElement>('#security-new-password');
    const confirmation = canvasElement.querySelector<HTMLInputElement>('#security-confirm-password');
    if (!next || !confirmation) throw new Error('Password review fields are unavailable');
    fill(next, 'story-review-only-secret');
    fill(confirmation, 'story-review-only-secret');
    button(canvasElement, m.auth_security_password_review())!.click();
    await waitFor(() => button(canvasElement, m.auth_security_password_confirm()));
    if (canvasElement.textContent?.includes('story-review-only-secret'))
      throw new Error('Password review must not show the entered password');
  },
};
export const Empty = {
  render: () => (
    <AuthStory>
      <SecurityPage
        identitySource={identitySource}
        initial={{
          ...initial,
          passkeys: { kind: 'ready', passkeys: [] },
          page: { ...initial.page!, passkeys: { kind: 'ready', limit: 32, truncated: false, rows: [] } },
        }}
        inventorySource={emptyInventory}
      />
    </AuthStory>
  ),
};
const partialSessions = otherSessionsInitial.page.sessions.rows.map((row) =>
  row.current
    ? row
    : {
        ...row,
        client_id: 'reading-companion',
        client_display_name:
          'Reading companion for the East Harbour community library and neighbourhood reading groups',
        user_agent: 'Mozilla/5.0 (Android 15) Firefox/134.0',
      },
);
export const IncompleteCheckup = {
  render: () => (
    <AuthStory>
      <SecurityPage
        identitySource={identitySource}
        initial={{
          ...otherSessionsInitial,
          sessions: partialSessions,
          page: {
            ...otherSessionsInitial.page,
            sessions: { ...otherSessionsInitial.page.sessions, rows: partialSessions, truncated: true },
            passkeys: { kind: 'unavailable' },
          },
          passkeys: { kind: 'failure', message: m.auth_security_passkeys_failed() },
        }}
        inventorySource={populatedInventory}
      />
    </AuthStory>
  ),
};
export const Unavailable = {
  render: () => (
    <AuthStory>
      <SecurityPage identitySource={identitySource} initial={initial} inventorySource={unavailableInventory} />
    </AuthStory>
  ),
};
export const Preparing = {
  render: () => (
    <AuthStory>
      <SecurityPage identitySource={identitySource} initial={initial} inventorySource={preparingInventory} />
    </AuthStory>
  ),
};
export const SignedOut = {
  globals: { visitor: 'guest' },
  render: () => (
    <AuthStory>
      <SecurityPage identitySource={identitySource} initial={{ kind: 'signed-out' }} />
    </AuthStory>
  ),
};
export const ConsentReduced = {
  name: 'Confirm removal of all app permissions',
  tags: ['!dev', 'interaction'],
  render: () => (
    <AuthStory>
      <SecurityPage identitySource={identitySource} initial={initial} inventorySource={populatedInventory} />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const control = await waitFor(() =>
      button(canvasElement, m.auth_inventory_review_named({ name: 'Reading companion' })),
    );
    control.click();
    (await waitFor(() => button(canvasElement, m.auth_inventory_remove_named({ name: 'Reading companion' })))).click();
    (await waitFor(() => button(canvasElement, m.auth_inventory_remove()))).click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_connected_operation_acknowledged()));
  },
};
export const Denied = {
  render: () => (
    <AuthStory>
      <SecurityPage identitySource={identitySource} initial={initial} inventorySource={deniedInventory} />
    </AuthStory>
  ),
};
export const LastCredential = {
  render: () => (
    <AuthStory mode="last-credential">
      <SecurityPage
        identitySource={identitySource}
        initial={initial}
        inventorySource={emptyInventory}
        securitySource={{ act: async () => ({ kind: 'last-credential' }), read: async () => ({ kind: 'unavailable' }) }}
      />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const remove = await waitFor(() =>
      canvasElement.querySelector<HTMLButtonElement>(
        `button[aria-label="${m.auth_security_passkey_remove_named({ name: 'Security key' })}"]`,
      ),
    );
    remove.click();
    (await waitFor(() => button(canvasElement, m.auth_security_confirm_passkey()))).click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_security_passkey_last_credential()));
    if (!canvasElement.textContent?.includes('Security key')) throw new Error('Last credential must remain available');
  },
};

// Presentation fixtures only; native recovery proof belongs to owner acceptance.
function recoveryStory(unavailable: boolean) {
  const source: SecuritySource = {
    act: async () => ({ kind: 'unknown' }),
    read: async () =>
      unavailable
        ? { kind: 'unavailable' }
        : {
            kind: 'ready',
            sessions: initial.kind === 'ready' ? initial.sessions : [],
            passkeys: [],
            page: { ...initial.page!, passkeys: { kind: 'ready', rows: [], limit: 32, truncated: false } },
            presence: 'absent',
          },
  };
  return {
    render: () => (
      <AuthStory>
        <SecurityPage
          identitySource={identitySource}
          initial={initial}
          inventorySource={emptyInventory}
          securitySource={source}
        />
      </AuthStory>
    ),
    play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const remove = await waitFor(() =>
        canvasElement.querySelector<HTMLButtonElement>(
          `button[aria-label="${m.auth_security_passkey_remove_named({ name: 'Security key' })}"]`,
        ),
      );
      remove.click();
      (await waitFor(() => button(canvasElement, m.auth_security_confirm_passkey()))).click();
      await waitFor(() => canvasElement.textContent?.includes(m.auth_security_passkey_unknown()));
      (await waitFor(() => button(canvasElement, m.auth_security_check_current()))).click();
      await waitFor(() =>
        canvasElement.textContent?.includes(
          unavailable ? m.auth_security_readback_unavailable() : m.auth_security_passkey_absent(),
        ),
      );
    },
  };
}
export const LostResponseReadback = recoveryStory(false);
export const LostResponseUnavailable = recoveryStory(true);

export const IdentityUnavailable = {
  render: () => (
    <AuthStory>
      <SecurityPage initial={initial} inventorySource={populatedInventory} identitySource={unavailableIdentity} />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => button(canvasElement, m.auth_account_identity_retry()));
    await waitFor(() => canvasElement.textContent?.includes(m.auth_security_change_password()));
  },
};

const partialKeys = Array.from({ length: 32 }, (_, index) => ({
  id: `saved-key-${index}`,
  name:
    index === 0
      ? ''
      : index === 1
        ? 'Work laptop — East Harbour community library and neighbourhood reading groups'
        : ['Home laptop', 'Phone', 'Tablet'][index % 3]!,
  created_at: new Date(Date.UTC(2026, 9, 28 - index * 14, 9)).toISOString(),
  last_used_at: index % 2 ? '2026-10-29T08:00:00Z' : null,
  remove: 'allowed' as const,
}));

function targetState(phase: 'review' | 'busy' | 'unknown' | 'present' | 'truncated') {
  const source: SecuritySource = {
    act: () => (phase === 'busy' ? new Promise(() => {}) : Promise.resolve({ kind: 'unknown' })),
    read: async () => ({
      kind: 'ready',
      sessions: initial.kind === 'ready' ? initial.sessions : [],
      passkeys:
        phase === 'truncated' ? partialKeys : initial.passkeys.kind === 'ready' ? initial.passkeys.passkeys : [],
      ...(phase === 'truncated'
        ? {
            page: {
              ...initial.page!,
              passkeys: { kind: 'ready' as const, rows: partialKeys, limit: 32, truncated: true },
            },
          }
        : {}),
      presence: phase === 'truncated' ? 'unknown' : 'present',
    }),
  };
  return {
    render: () => (
      <AuthStory>
        <SecurityPage
          identitySource={identitySource}
          initial={initial}
          inventorySource={emptyInventory}
          securitySource={source}
        />
      </AuthStory>
    ),
    play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      (await waitFor(() => button(canvasElement, m.auth_security_passkey_remove()))).click();
      if (phase === 'review') {
        await waitFor(() => canvasElement.querySelector('[role="dialog"]'));
        return;
      }
      (await waitFor(() => button(canvasElement, m.auth_security_confirm_passkey()))).click();
      if (phase === 'busy') return;
      await waitFor(() => canvasElement.textContent?.includes(m.auth_security_passkey_unknown()));
      if (phase === 'unknown') return;
      (await waitFor(() => button(canvasElement, m.auth_security_check_current()))).click();
      await waitFor(() =>
        canvasElement.textContent?.includes(
          phase === 'present' ? m.auth_security_passkey_present() : m.auth_security_target_incomplete(),
        ),
      );
    },
  };
}
export const PasskeyReview = targetState('review');

// The registration times print in the same minute. Only the middle of the record IDs differs.
const unnamedKeys = ['7', '9'].map((digit, index) => ({
  id: `9cec8108-e9ea-4${digit}c7-a386-f0276ccd0092`,
  name: '',
  created_at: `2026-10-29T09:00:${index ? '12' : '55'}Z`,
  last_used_at: null,
  remove: 'allowed' as const,
}));
function UnnamedPasskeysExample() {
  const saved = useRef(unnamedKeys);
  const inventory = () => ({
    ...initial,
    passkeys: { kind: 'ready' as const, passkeys: saved.current },
    page: { ...initial.page!, passkeys: { kind: 'ready' as const, rows: saved.current, limit: 32, truncated: false } },
  });
  return (
    <AuthStory
      onRenamePasskey={(id, name) => {
        if (!saved.current.some((row) => row.id === id)) return false;
        saved.current = saved.current.map((row) => (row.id === id ? { ...row, name } : row));
        return true;
      }}
    >
      <SecurityPage
        identitySource={identitySource}
        initial={inventory()}
        inventorySource={emptyInventory}
        securitySource={{
          load: async () => inventory(),
          act: async () => ({ kind: 'unknown' }),
          read: async () => ({
            kind: 'ready',
            sessions: initial.sessions,
            passkeys: saved.current,
            page: inventory().page,
            presence: 'present',
          }),
        }}
      />
    </AuthStory>
  );
}

export const UnnamedPasskeys = {
  name: 'Choose between two unnamed passkeys',
  render: () => <UnnamedPasskeysExample />,
};

export const RemovalBusy = targetState('busy');
export const RemovalUnknown = targetState('unknown');
export const CurrentTargetPresent = targetState('present');
export const TruncatedTargetMissing = targetState('truncated');

function TruncatedRegistrationReviewStory() {
  const statusRef = useRef<HTMLDivElement>(null);
  return (
    <AuthStory>
      <section aria-labelledby="registration-review-heading" className="auth-login-form">
        <h2 id="registration-review-heading">{m.auth_security_passkeys_heading()}</h2>
        <PasskeyEnrollmentView
          state={{
            attemptId: 1,
            accountId: storyAccount,
            phase: 'reviewed',
            possibleEffect: true,
            reviewRequired: true,
          }}
          reading={false}
          truncated
          canReview
          statusRef={statusRef}
          check={() => {}}
          finish={() => {}}
        />
      </section>
    </AuthStory>
  );
}

export const TruncatedRegistrationReview = { render: () => <TruncatedRegistrationReviewStory /> };
export const CurrentSessionReview = {
  render: () => (
    <AuthStory>
      <SecurityPage identitySource={identitySource} initial={initial} inventorySource={emptyInventory} />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_security_sign_out()))).click();
    await waitFor(() => canvasElement.querySelector('[role="dialog"]'));
  },
};

export const OtherSessionsReview = {
  render: () => (
    <AuthStory>
      <SecurityPage identitySource={identitySource} initial={otherSessionsInitial} inventorySource={emptyInventory} />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_security_other_sessions_action()))).click();
    await waitFor(() => canvasElement.querySelector('[role="dialog"]'));
  },
};

const authenticatorSetup: AuthenticatorTransport = {
  read: async () => ({ kind: 'managed', factorId: null, stepUpRequired: false }),
  send: async (_target, _factorId, command) => {
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    if (command.path === 'setup')
      return {
        kind: 'setup',
        enrollment: {
          setupId: 'story-setup',
          uri: `otpauth://totp/REZICS:reader?secret=${secret}&issuer=REZICS`,
          secret,
        },
      };
    if (command.path === 'confirm')
      return {
        kind: 'codes',
        backup: {
          codes: Array.from({ length: 10 }, (_, index) => `abcd-000${index}-ef01-2345-6789`),
          reauthenticate: true,
        },
      };
    return { kind: 'unknown' };
  },
};
function AuthenticatorStory({ mode }: { mode: 'setup' | 'enabled' | 'step-up' }) {
  const source: AuthenticatorTransport =
    mode === 'setup'
      ? authenticatorSetup
      : {
          ...authenticatorSetup,
          read: async () => ({ kind: 'managed', factorId: 'story-factor', stepUpRequired: mode === 'step-up' }),
        };
  return (
    <AuthStory>
      <SecurityPage
        identitySource={identitySource}
        initial={initial}
        inventorySource={emptyInventory}
        securitySource={{
          authenticator: source,
          read: async () => ({ kind: 'unavailable' }),
          act: async () => ({ kind: 'unknown' }),
        }}
      />
    </AuthStory>
  );
}
export const AuthenticatorSetup = {
  render: () => <AuthenticatorStory mode="setup" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_factor_enable()))).click();
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role="dialog"][data-open]'));
    (await waitFor(() => button(dialog, m.auth_factor_enable()))).click();
    await waitFor(() => dialog.querySelector('img'));
  },
};
export const AuthenticatorBackupCodes = {
  render: () => <AuthenticatorStory mode="setup" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await AuthenticatorSetup.play({ canvasElement });
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role="dialog"][data-open]'));
    fill(await waitFor(() => dialog.querySelector<HTMLInputElement>('input')), '123456');
    (await waitFor(() => button(dialog, m.auth_factor_verify()))).click();
    await waitFor(() => button(dialog, m.auth_factor_copy_codes()));
    if (dialog.querySelector('img')) throw new Error('The setup key remained after activation');
  },
};
export const AuthenticatorEnabled = { render: () => <AuthenticatorStory mode="enabled" /> };
export const AuthenticatorStepUp = { render: () => <AuthenticatorStory mode="step-up" /> };
