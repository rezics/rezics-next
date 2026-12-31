import { activityMessages } from './activity-messages';
import {
  ArrowLeft,
  ArrowUp,
  Fingerprint,
  History,
  LogIn,
  KeyRound,
  Laptop,
  Link2,
  Mail,
  PanelsTopLeft,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { linkSection } from './social';
import { AccountTaskLink } from './account-task-link';
import { m } from './paraglide/messages.js';
import { PERSONAL_AGENT_CLIENT_ID, type SecurityPageEnvelope } from '@rezics/auth-contract';

/** The target is absent from the initial loading document. Do not replay the jump on refresh or return. */
export function useSecurityEntry(ready: boolean) {
  const entered = useRef(false);
  useLayoutEffect(() => {
    if (!ready) return;
    // Native Back restores scroll but leaves keyboard focus in the previous fragment.
    function restoreCheckupLink(event: HashChangeEvent) {
      if (window.location.hash) return;
      const previous = new URL(event.oldURL).hash;
      const links = document.querySelectorAll<HTMLAnchorElement>('.auth-security-page #checkup a[href^="#"]');
      Array.from(links)
        .find((link) => link.hash === previous)
        ?.focus({ preventScroll: true });
    }
    window.addEventListener('hashchange', restoreCheckupLink);
    return () => window.removeEventListener('hashchange', restoreCheckupLink);
  }, [ready]);
  useLayoutEffect(() => {
    if (!ready || entered.current) return;
    entered.current = true;
    if (!window.location.hash || (document.activeElement && document.activeElement !== document.body)) return;
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target?.matches('.auth-security-page section[id][tabindex="-1"]')) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'start' });
  }, [ready]);
}

export function SecurityCheckupReturn() {
  return (
    <a href="#checkup" className="auth-checkup-return">
      <ArrowUp aria-hidden="true" size={16} />
      {m.auth_security_checkup()}
    </a>
  );
}

function passkeySummary(inventory: SecurityPageEnvelope['passkeys']) {
  if (inventory.kind !== 'ready') return m.auth_security_checkup_unavailable();
  if (inventory.truncated) return m.auth_security_checkup_incomplete();
  if (!inventory.rows.length) return m.auth_security_checkup_no_passkeys();
  return m.auth_security_checkup_passkeys({ count: inventory.rows.length });
}

function sessionSummary(inventory: SecurityPageEnvelope['sessions']) {
  if (inventory.kind !== 'ready') return m.auth_security_checkup_unavailable();
  if (inventory.truncated) return m.auth_security_checkup_incomplete();
  if (inventory.rows.some((row) => row.client_id === PERSONAL_AGENT_CLIENT_ID))
    return m.auth_agent_sessions({ count: inventory.rows.length });
  return m.auth_security_checkup_sessions({ count: inventory.rows.length });
}

export function SecurityCheckup({
  page,
  reviewing,
  email,
  password,
  protection,
  social,
  authenticator,
  passkeys,
}: {
  page: SecurityPageEnvelope;
  reviewing: boolean;
  email: boolean;
  password: boolean;
  protection: boolean;
  social: boolean;
  authenticator: boolean;
  passkeys: boolean;
}) {
  return (
    <section id="checkup" tabIndex={-1} aria-labelledby="security-checkup-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="security-checkup-heading">{m.auth_security_checkup()}</h2>
        <a href="/" className="inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4">
          <ArrowLeft aria-hidden="true" size={16} />
          {m.auth_security_rezics_account()}
        </a>
      </div>
      <nav aria-labelledby="security-checkup-heading" className="grid gap-x-5 sm:grid-cols-2">
        {protection ? (
          <AccountTaskLink href="#account-protection" icon={ShieldCheck} title={m.auth_device_settings()} />
        ) : null}
        <AccountTaskLink href="/activity" icon={History} title={activityMessages().heading} />
        <AccountTaskLink
          href="#devices"
          icon={Laptop}
          title={m.auth_security_devices()}
          description={reviewing ? undefined : sessionSummary(page.sessions)}
        />
        {passkeys ? (
          <AccountTaskLink
            href="#passkeys"
            icon={Fingerprint}
            title={m.auth_security_passkeys_heading()}
            description={reviewing ? undefined : passkeySummary(page.passkeys)}
          />
        ) : null}
        <AccountTaskLink
          href="#connections"
          icon={Link2}
          title={m.auth_security_connections()}
          description={m.auth_security_checkup_connections()}
        />
        {social ? <AccountTaskLink href={'#' + linkSection} icon={LogIn} title={m.auth_social_heading()} /> : null}
        {authenticator ? (
          <AccountTaskLink
            href="#authenticator"
            icon={ScanLine}
            title={m.auth_factor_heading()}
            description={m.auth_security_checkup_factor()}
          />
        ) : null}
        {email ? <AccountTaskLink href="#email" icon={Mail} title={m.auth_security_email_change_heading()} /> : null}
        {password ? (
          <AccountTaskLink href="#password" icon={KeyRound} title={m.auth_security_change_password()} />
        ) : null}
        <AccountTaskLink href="#applications" icon={PanelsTopLeft} title={m.auth_inventory_clients_heading()} />
      </nav>
    </section>
  );
}
