import type { SecurityLoadResult } from '../../../security';
import { storyAccount } from '../../support/auth-story';

export const initial: Extract<SecurityLoadResult, { kind: 'ready' }> = {
  kind: 'ready',
  accountId: storyAccount,
  sessions: [
    {
      id: 'current',
      client_id: 'login',
      created_at: '2026-10-30T09:00:00Z',
      expires_at: '2026-11-06T09:00:00Z',
      user_agent: null,
      current: true,
      revoke: 'allowed',
    },
  ],
  passkeys: {
    kind: 'ready',
    passkeys: [
      {
        id: 'passkey',
        name: 'Security key',
        created_at: '2026-10-29T09:00:00Z',
        last_used_at: null,
        remove: 'allowed',
      },
    ],
  },
};
initial.page = {
  viewer: { account_id: storyAccount, session_id: 'current', client_id: 'login' },
  actions: { change_password: 'allowed', register_passkey: 'allowed', revoke_other_sessions: 'allowed' },
  sessions: {
    kind: 'ready',
    rows: initial.sessions.map((row) => ({ ...row, client_display_name: null, revoke: 'allowed' })),
    limit: 64,
    truncated: false,
  },
  passkeys: {
    kind: 'ready',
    rows:
      initial.passkeys.kind === 'ready' ? initial.passkeys.passkeys.map((row) => ({ ...row, remove: 'allowed' })) : [],
    limit: 32,
    truncated: false,
  },
};

const otherSession = {
  ...initial.sessions[0]!,
  id: 'other',
  client_id: 'rezics-website',
  client_display_name: null,
  current: false,
  revoke: 'allowed' as const,
};
export const otherSessionsInitial = {
  ...initial,
  sessions: [...initial.sessions, otherSession],
  page: {
    ...initial.page,
    sessions: {
      kind: 'ready' as const,
      rows: [
        ...initial.sessions.map((row) => ({ ...row, client_display_name: null, revoke: 'allowed' as const })),
        otherSession,
      ],
      limit: 64,
      truncated: false,
    },
  },
};

const sessions = (['last-credential', 'unavailable', 'step-up-required'] as const).map((revoke, i) => ({
  ...initial.sessions[0]!,
  id: `advice-${i}`,
  revoke,
  client_display_name: 'Reading companion with a very long application and device label for shared responsibilities',
}));
export const adviceInitial = {
  ...initial,
  sessions,
  page: { ...initial.page!, sessions: { kind: 'ready' as const, rows: sessions, limit: 64, truncated: false } },
};
