import type { RecoveryPage } from '../../recovery-page';

export const recoveryStartAdvice = {
  stage: 'start',
  viewer: { kind: 'signed-out' },
  methods: { email: true, password: true, passkey: true },
  requirements: { email_max_length: 254, password_min_length: 8, password_max_length: 128 },
  continuation: 'sign-in',
  actions: { start: true, complete: false, authenticate: false },
} satisfies RecoveryPage;

// Stay in the fictional inbox. A story never creates credentials or contacts a mailbox.
export function recoveryKeyResponse(path: string) {
  return path === '/recovery/passkey/start'
    ? Response.json({ stage: 'mail', attempt_id: 'story-inbox' })
    : Response.json({ error: 'authentication_denied' }, { status: 401 });
}
