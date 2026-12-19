import { activityMessages } from './activity-messages';
import { appDirectoryMessages } from './app-directory-messages';
import { sharingMessages } from './sharing-messages';
import { accountDataMessages } from './account-data-messages';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  AtSign,
  Bot,
  Building2,
  CodeXml,
  FileDown,
  FileText,
  Fingerprint,
  History,
  KeyRound,
  Laptop,
  LayoutGrid,
  Link2,
  Mail,
  MonitorSmartphone,
  PanelsTopLeft,
  ScanLine,
  Settings2,
  Share2,
  ShieldCheck,
  Trash2,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { AccountTaskLink } from './account-task-link';
import { m } from './paraglide/messages.js';
import type { Locale } from './paraglide/runtime.js';
import { websiteOrigin } from './recovery-navigation';
import './account-home-guide.css';

/** Public review navigation. Private identity and native command advice stay with their owners. */
export function AccountHomeGuide({ locale }: { locale: Locale }) {
  const origin = websiteOrigin(import.meta.env.PUBLIC_ORIGIN ?? 'https://rezics.com');
  const website = origin && `${origin}/${locale}`;
  return (
    <div className="auth-home-guide">
      <nav className="auth-home-guide-group" aria-labelledby="auth-home-security-heading">
        <h2 id="auth-home-security-heading">{m.auth_home_security()}</h2>
        <AccountTaskLink
          href="/security#checkup"
          icon={ShieldCheck}
          title={m.auth_security_checkup()}
          description={m.auth_home_security_description()}
        />
        <AccountTaskLink href="/activity" icon={History} title={activityMessages(locale).heading} />
        <AccountTaskLink href="/security#email" icon={Mail} title={m.auth_security_email_change_heading()} />
        <AccountTaskLink href="/security#password" icon={KeyRound} title={m.auth_security_change_password()} />
        <AccountTaskLink href="/security#passkeys" icon={Fingerprint} title={m.auth_security_passkeys_heading()} />
        <AccountTaskLink href="/security#authenticator" icon={ScanLine} title={m.auth_factor_heading()} />
      </nav>

      <nav className="auth-home-guide-group" aria-labelledby="auth-home-apps-heading">
        <h2 id="auth-home-apps-heading">{m.auth_home_apps_group()}</h2>
        <AccountTaskLink href="/security#devices" icon={Laptop} title={m.auth_security_devices()} />
        <AccountTaskLink href="/device" icon={MonitorSmartphone} title={m.auth_device_heading()} />
        <AccountTaskLink href="/security#connections" icon={Link2} title={m.auth_security_connections()} />
        <AccountTaskLink href="/sharing" icon={Share2} title={sharingMessages(locale).heading} />
        <AccountTaskLink href="/apps" icon={LayoutGrid} title={appDirectoryMessages(locale).heading} />
        <AccountTaskLink
          href="/security#applications"
          icon={PanelsTopLeft}
          title={m.auth_inventory_clients_heading()}
        />
        <AccountTaskLink href="/developers" icon={CodeXml} title={m.auth_home_developers()} />
      </nav>

      <nav className="auth-home-guide-group" aria-labelledby="auth-home-settings-heading">
        <h2 id="auth-home-settings-heading">{m.auth_home_settings_heading()}</h2>
        {website ? (
          <>
            <AccountTaskLink href={`${website}/settings#profile`} icon={UserRound} title={m.auth_home_profile()} />
            <AccountTaskLink href={`${website}/settings#account`} icon={Settings2} title={m.auth_home_settings()} />
          </>
        ) : null}
        <AccountTaskLink href="/account/rename" icon={AtSign} title={m.auth_home_rename()} />
        <AccountTaskLink href="/data" icon={FileDown} title={accountDataMessages(locale).heading} />
        <AccountTaskLink href="/privacy-contact" icon={FileText} title={m.auth_privacy_contact_heading()} />
        <AccountTaskLink
          href="/account/delete"
          icon={Trash2}
          title={m.auth_home_delete()}
          description={m.auth_home_delete_description()}
          destructive
        />
      </nav>

      <nav className="auth-home-guide-group" aria-labelledby="auth-home-accounts-heading">
        <h2 id="auth-home-accounts-heading">{m.auth_home_accounts_group()}</h2>
        {website ? (
          <AccountTaskLink href={`${website}/accounts`} icon={UsersRound} title={m.auth_home_directory()} />
        ) : null}
        <AccountTaskLink
          href="/organizations/new"
          icon={Building2}
          title={m.auth_home_organization()}
          description={m.auth_home_organization_description()}
        />
        <AccountTaskLink
          href="/automated/new"
          icon={Bot}
          title={m.auth_home_automated()}
          description={m.auth_home_automated_description()}
        />
      </nav>

      <details className="auth-home-preparation">
        <NativeDisclosureSummary className="auth-disclosure">{m.auth_home_selection_heading()}</NativeDisclosureSummary>
        <p>{m.auth_home_selection_description()}</p>
        <div className="auth-home-selection">
          <section aria-labelledby="auth-home-members-heading">
            <h2 id="auth-home-members-heading">{m.auth_home_members()}</h2>
            <p>{m.auth_home_members_description()}</p>
          </section>
          <section aria-labelledby="auth-home-org-delete-heading">
            <h2 id="auth-home-org-delete-heading">{m.auth_home_organization_delete()}</h2>
            <p>{m.auth_home_organization_delete_description()}</p>
          </section>
          <section aria-labelledby="auth-home-transfer-heading">
            <h2 id="auth-home-transfer-heading">{m.auth_home_transfer()}</h2>
            <p>{m.auth_home_transfer_description()}</p>
          </section>
          <section aria-labelledby="auth-home-opening-heading">
            <h2 id="auth-home-opening-heading">{m.auth_home_opening()}</h2>
            <p>{m.auth_home_opening_description()}</p>
          </section>
        </div>
      </details>
    </div>
  );
}
