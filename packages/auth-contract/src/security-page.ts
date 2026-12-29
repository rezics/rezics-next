import type { NamedDevice } from './device.ts';

/** Observations of the existing own-human command guards, never an authorization. */
export type SecurityAdvice = 'allowed' | 'step-up-required' | 'last-credential' | 'capacity' | 'unavailable';
export type SecurityPageSession = {
  id: string;
  client_id: string;
  client_display_name: string | null;
  created_at: string;
  expires_at: string;
  user_agent: string | null;
  current: boolean;
  revoke: SecurityAdvice;
  device?: NamedDevice;
};
export type SecurityPagePasskey = {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
  remove: SecurityAdvice;
};
type SecurityPageInventory<T> =
  | { kind: 'ready'; rows: T[]; limit: number; truncated: boolean }
  | { kind: 'unavailable' };
export type SecurityPageEnvelope = {
  viewer: { account_id: string; session_id: string; client_id: string };
  sessions: SecurityPageInventory<SecurityPageSession>;
  passkeys: SecurityPageInventory<SecurityPagePasskey>;
  actions: {
    change_password: SecurityAdvice;
    register_passkey: SecurityAdvice;
    revoke_other_sessions: 'allowed' | 'step-up-required' | 'unavailable';
  };
};
