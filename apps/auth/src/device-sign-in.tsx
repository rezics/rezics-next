import { AccountIdentifier } from './private-account';
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { LocaleProvider } from '@rezics/ui/locale';
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import qrcode from 'qrcode-generator';
import { AuthActions, AuthNotice, AuthTask } from './auth-task-view';
import { AuthButton as Button } from './button';
import { deviceRequest } from './device-approval';
import { createApprover, digest, signInstallation, signApproval } from './installation';
import { m } from './paraglide/messages.js';
import { useInterfaceLocale } from './locale-observation';

export type PendingLogin = {
  status: 'installation_required';
  challenge: string;
  account_id: string;
  hardware: PublicKeyCredentialRequestOptionsJSON | null;
};
type Scope = 'temporary' | 'account' | 'approver';
const powers = { temporary: m.auth_device_temporary, account: m.auth_device_account, approver: m.auth_device_approver };
type Choice = { choose: true; promotion: boolean; fingerprint: string; approval: string };

function NewInstallation({
  pending,
  choice,
  resolve,
  isCurrent,
}: {
  pending: PendingLogin;
  choice: Choice;
  resolve: (value: unknown) => void;
  isCurrent: () => boolean;
}) {
  const locale = useInterfaceLocale();
  const [busy, setBusy] = useState(false);
  const [vault, setVault] = useState(false);
  const [scan, setScan] = useState<{ review: string; scope: Scope; expiry: string } | null>(null);
  const code = useMemo(() => {
    if (!scan) return;
    const qr = qrcode(0, 'M');
    qr.addData(location.origin + '/login#approve=' + scan.review);
    qr.make();
    return qr.createDataURL(5, 20);
  }, [scan]);
  const { account_id, challenge } = pending;
  async function request(scope: Scope) {
    setBusy(true);
    try {
      const enrollment = scope === 'approver' ? await createApprover(account_id, choice.approval) : undefined;
      if (!isCurrent()) return;
      const result = await deviceRequest<{ review: string; expires_at: string }>({
        op: 'request',
        challenge,
        scope,
        vault: vault && scope === 'account',
        enrollment,
      });
      if (!/^[0-9a-f-]{36}$/.test(result.review) || !Number.isFinite(Date.parse(result.expires_at))) throw new Error();
      setScan({ review: result.review, scope, expiry: result.expires_at });
    } catch {
      resolve(null);
    }
  }
  useEffect(() => {
    if (!scan) return;
    let active = true;
    let timer: number;
    const check = async () => {
      if (!active || !isCurrent()) return;
      try {
        const proof = await signInstallation(account_id, 'finish', await digest([challenge, scan.scope]));
        if (!active || !isCurrent()) return;
        const result = await deviceRequest<{ waiting?: boolean }>({ op: 'finish', challenge, proof });
        if (!active) return;
        if (result.waiting === true) timer = window.setTimeout(check, 2500);
        else resolve(result);
      } catch {
        if (active) resolve(null);
      }
    };
    timer = window.setTimeout(check, 2500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [scan, account_id, challenge, isCurrent, resolve]);
  return (
    <LocaleProvider locale={locale}>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) resolve(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{m.auth_device_new()}</DialogTitle>
            <DialogDescription>{scan ? m.auth_device_scan() : m.auth_device_choose()}</DialogDescription>
          </DialogHeader>
          <AuthNotice>{m.auth_device_compare({ fingerprint: choice.fingerprint })}</AuthNotice>
          {scan ? (
            <div className="grid justify-items-center gap-3">
              <img src={code} width="236" height="236" className="max-w-full rounded-md" alt={m.auth_device_new()} />
              <p>{powers[scan.scope]()}</p>
              {vault && scan.scope === 'account' && <p>{m.auth_device_vault_continue()}</p>}
              <p role="status">{m.auth_device_wait({ time: new Date(scan.expiry).toLocaleTimeString() })}</p>
            </div>
          ) : (
            <div className="grid gap-3">
              {!choice.promotion && (
                <label className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={vault}
                    disabled={busy}
                    onChange={(event) => setVault(event.target.checked)}
                  />
                  {m.auth_device_vault_request()}
                </label>
              )}
              {(['account', 'approver', 'temporary'] as const)
                .filter((scope) => (choice.promotion ? scope === 'approver' : !vault || scope === 'account'))
                .map((scope) => (
                  <Button
                    key={scope}
                    variant={scope === 'account' ? 'default' : 'outline'}
                    disabled={busy}
                    onClick={() => void request(scope)}
                  >
                    {powers[scope]()}
                  </Button>
                ))}
            </div>
          )}
          <Button variant="ghost" onClick={() => resolve(null)}>
            {m.auth_device_cancel()}
          </Button>
        </DialogContent>
      </Dialog>
    </LocaleProvider>
  );
}

// One dialog owns the existing sign-in attempt across ordinary sign-in, step-up and inline prompts.
export async function finishDeviceLogin(pending: PendingLogin, isCurrent: () => boolean): Promise<unknown> {
  const { challenge, account_id } = pending;
  const cancel = () => {
    void deviceRequest({ op: 'cancel', challenge }).catch(() => {});
  };
  try {
    const proof = await signInstallation(account_id, 'login', challenge);
    if (!isCurrent()) throw new Error();
    const hardware = pending.hardware ? await startAuthentication({ optionsJSON: pending.hardware }) : undefined;
    if (!isCurrent()) throw new Error();
    const choice = await deviceRequest<Choice | { account_id: string }>({ op: 'prove', challenge, proof, hardware });
    if (!('choose' in choice)) return choice;
    if (
      !isCurrent() ||
      choice.choose !== true ||
      typeof choice.approval !== 'string' ||
      typeof choice.fingerprint !== 'string'
    )
      throw new Error();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    return await new Promise((resolve) => {
      let live = true;
      const finish = (value: unknown) => {
        if (!live) return;
        live = false;
        clearInterval(check);
        window.removeEventListener('pagehide', leave);
        root.unmount();
        container.remove();
        if (!value) cancel();
        resolve(value);
      };
      const leave = () => finish(null);
      window.addEventListener('pagehide', leave);
      const check = window.setInterval(() => {
        if (!isCurrent()) leave();
      }, 350);
      root.render(
        <NewInstallation pending={pending} choice={choice} isCurrent={() => live && isCurrent()} resolve={finish} />,
      );
    });
  } catch {
    cancel();
    return null;
  }
}

type Review = {
  account_id: string;
  label: string;
  client: string;
  scopes: string[];
  scope: Scope;
  fingerprint: string;
  time: string;
  options: PublicKeyCredentialRequestOptionsJSON;
  deny: PublicKeyCredentialRequestOptionsJSON;
  vault?: PublicKeyCredentialRequestOptionsJSON;
};
export function ReviewDevice({ review }: { review: string }) {
  const [details, setDetails] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const read = async () => {
      const request = { op: 'review', review };
      const { account_id } = await deviceRequest<{ account_id: string }>(request, {}, controller.signal);
      const proof = await signInstallation(account_id, 'review', review);
      const current = await deviceRequest<Review>({ ...request, proof }, {}, controller.signal);
      if (current.account_id !== account_id || !Object.hasOwn(powers, current.scope) || !Array.isArray(current.scopes))
        throw new Error();
      if (!controller.signal.aborted) setDetails(current);
    };
    void read().catch(() => {
      if (!controller.signal.aborted) setMessage(m.auth_device_unavailable());
    });
    return () => controller.abort();
  }, [review]);
  async function decide(decision: 'approve' | 'deny' | 'vault') {
    if (!details || busy) return;
    setBusy(true);
    try {
      const proof = await signInstallation(details.account_id, 'review', review);
      const optionsJSON =
        decision === 'approve' ? details.options : decision === 'vault' ? details.vault! : details.deny;
      const assertion = await startAuthentication({ optionsJSON });
      const authorization = await signApproval(details.account_id, optionsJSON.challenge);
      const result = await deviceRequest<{ done: boolean; handoff?: string }>({
        op: 'decide',
        review,
        decision,
        assertion,
        proof,
        authorization,
      });
      if (result.done !== true) throw new Error();
      if (decision === 'vault' && result.handoff && /^[0-9a-f-]{36}$/.test(result.handoff)) {
        location.assign('https://vault.rezics.com/auth/continue?review=' + result.handoff);
        return;
      }
      setMessage(decision === 'approve' ? m.auth_device_approved() : m.auth_device_denied());
    } catch {
      setMessage(m.auth_device_unavailable());
    } finally {
      setDetails(null);
      setBusy(false);
    }
  }
  return (
    <AuthTask>
      <h2>{m.auth_device_review_login()}</h2>
      {details ? (
        <>
          <p>{m.auth_device_compare({ fingerprint: details.fingerprint })}</p>
          <AuthNotice>
            <strong>{powers[details.scope]()}</strong>
            <AccountIdentifier accountId={details.account_id} />
            <p>{details.label}</p>
            <p>{new Date(details.time).toLocaleString()}</p>
            <p>{[details.client, ...details.scopes].join(' · ')}</p>
          </AuthNotice>
          <p>{details.vault ? m.auth_device_vault_review() : m.auth_device_no_vault()}</p>
          <AuthActions>
            {details.vault && (
              <Button disabled={busy} onClick={() => void decide('vault')}>
                {m.auth_device_vault_approve()}
              </Button>
            )}
            <Button disabled={busy} onClick={() => void decide('approve')}>
              {details.vault ? m.auth_device_vault_account_only() : m.auth_device_allow()}
            </Button>
            <Button disabled={busy} variant="outline" onClick={() => void decide('deny')}>
              {m.auth_device_deny()}
            </Button>
          </AuthActions>
        </>
      ) : (
        <p role="status">{message || m.auth_inventory_loading()}</p>
      )}
      <a href="/security">{m.auth_security_heading()}</a>
    </AuthTask>
  );
}
