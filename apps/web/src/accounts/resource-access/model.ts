import type { KernelClient } from '@rezics/client';

export type AccessSnapshot = NonNullable<Awaited<ReturnType<KernelClient['grants']['get']>>['data']>;
export type Grant = AccessSnapshot['grants'][number];
export type Subject = Grant['subject'];
export type Identity = AccessSnapshot['identities'][number];
export type AccessState =
  | { status: 'ready'; page: AccessSnapshot }
  | {
      status: 'denied' | 'unavailable' | 'preparing' | 'loading';
    };
export type Change = {
  resourceId: string;
  operation: 'create' | 'change' | 'revoke';
  kind: 'direct' | 'role';
  subject: Exclude<Subject, { kind: 'realm' }>;
  role: string | null;
  actions: string[];
  valid: string;
  previous?: { role: string | null; actions: string[]; valid: string };
  key: string;
};
export type WriteResult = { status: 'saved' | 'denied' | 'conflict' | 'refused' | 'uncertain' | 'preparing' };
