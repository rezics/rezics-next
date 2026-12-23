import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { AuthButton } from '../button';
import { AuthPage } from '../frame';
import { signInstallation } from '../installation';
import { m } from '../paraglide/messages.js';

export const Route = createFileRoute('/vault-pair')({ component: VaultPair });

type Review = { account: string; challenge: string; suffix: string; review: string };
async function exchange(review: string, action: string, proof?: unknown) {
  const response = await fetch('/vault-pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ review, action, proof }),
    cache: 'no-store',
    redirect: 'error',
    credentials: 'same-origin',
  });
  if (!response.ok) throw Error(m.auth_device_pair_unavailable());
  return response;
}

function VaultPair() {
  const [item, setItem] = useState<Review>();
  const [message, setMessage] = useState(m.auth_device_pair_checking());
  const [busy, setBusy] = useState(false);
  const unavailable = m.auth_device_pair_unavailable();
  useEffect(() => {
    let active = true;
    const review = location.hash.slice(1);
    void exchange(review, 'inspect')
      .then((r) => r.json())
      .then((data) => {
        if (active) setItem({ ...data, review });
      })
      .catch(() => {
        if (active) setMessage(unavailable);
      });
    return () => {
      active = false;
    };
  }, []);
  async function decide(accepted: boolean) {
    if (!item || busy) return;
    setBusy(true);
    try {
      if (!accepted) {
        await exchange(item.review, 'cancel');
        setItem(undefined);
        setMessage(m.auth_device_pair_cancelled());
        return;
      }
      const proof = await signInstallation(item.account, 'vault-pair', item.challenge);
      const result = await (await exchange(item.review, 'confirm', proof)).json();
      location.replace(result.returnTo);
    } catch {
      setItem(undefined);
      setMessage(unavailable);
    } finally {
      setBusy(false);
    }
  }
  const [beforeCode, afterCode] = m.auth_device_pair_compare({ suffix: '\uFFFC' }).split('\uFFFC');
  return (
    <AuthPage heading={m.auth_device_pair_heading()}>
      {item ? (
        <div className="grid gap-4">
          <p>
            {beforeCode}
            <strong className="font-mono">{item.suffix}</strong>
            {afterCode}
          </p>
          <p className="break-all">{m.auth_account_identity_account_id({ accountId: item.account })}</p>
          <p>{m.auth_device_pair_sync()}</p>
          <AuthButton disabled={busy} onClick={() => void decide(true)}>
            {m.auth_device_pair_connect()}
          </AuthButton>
          <AuthButton variant="outline" disabled={busy} onClick={() => void decide(false)}>
            {m.auth_device_cancel()}
          </AuthButton>
        </div>
      ) : (
        <p role="status">{message}</p>
      )}
    </AuthPage>
  );
}
