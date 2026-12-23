import { useEffect, useState } from 'react';
import { AuthButton } from './button';
import { AuthNotice, AuthTaskSection } from './auth-task-view';
import { ErrorAlert } from './alert';
import { accountCommand } from './passkey-bootstrap';
import { m } from './paraglide/messages.js';

type Hold = { ready_at: string; attempt_id: string };
export function AccountRecovery({ accountId }: { accountId: string }) {
  const [cancelled, setCancelled] = useState<string | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setFailed(false);
    setHold(null);
    setPending(false);
    void accountCommand('/recovery/passkey/status', { account_id: accountId }, request.signal)
      .then(({ hold }) => {
        if (request.signal.aborted || hold === null) return;
        const row = hold as Hold;
        if (
          typeof row?.attempt_id !== 'string' ||
          typeof row.ready_at !== 'string' ||
          !Number.isFinite(Date.parse(row.ready_at))
        )
          throw new Error();
        setHold(row);
        setCancelled(null);
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener('focus', refresh);
    return () => {
      request.abort();
      window.removeEventListener('focus', refresh);
    };
  }, [accountId, revision]);
  if (!hold && !failed)
    return cancelled === accountId ? <AuthNotice role="status">{m.auth_kit_cancelled()}</AuthNotice> : null;
  return (
    <AuthTaskSection>
      <h2>{m.auth_kit_recovery()}</h2>
      {hold && (
        <>
          <AuthNotice role="alert">{m.auth_kit_pending({ time: new Date(hold.ready_at).toLocaleString() })}</AuthNotice>
          <AuthButton
            disabled={pending}
            aria-busy={pending}
            onClick={async () => {
              setPending(true);
              try {
                const result = await accountCommand('/recovery/passkey/cancel', {
                  account_id: accountId,
                  attempt_id: hold.attempt_id,
                });
                if (result.cancelled !== true) throw new Error();
                setCancelled(accountId);
                setRevision((value) => value + 1);
              } catch {
                setFailed(true);
              } finally {
                setPending(false);
              }
            }}
          >
            {m.auth_kit_cancel()}
          </AuthButton>
        </>
      )}
      {failed && (
        <>
          <ErrorAlert>{m.auth_kit_unavailable()}</ErrorAlert>
          <AuthButton onClick={() => setRevision((value) => value + 1)}>{m.auth_signup_retry()}</AuthButton>
        </>
      )}
    </AuthTaskSection>
  );
}
