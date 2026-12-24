import { activityMessages } from './activity-messages';
import { appDirectoryMessages } from './app-directory-messages';
import { sharingMessages } from './sharing-messages';
import { accountDataMessages } from './account-data-messages';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  ChevronDown,
  History,
  KeyRound,
  Laptop,
  Link2,
  MonitorSmartphone,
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
      <nav className="auth-home-review" aria-label={m.auth_security_heading()}>
        <AccountTaskLink href="/security#checkup" icon={ShieldCheck} title={m.auth_security_checkup()} />
        <AccountTaskLink href="/security#devices" icon={Laptop} title={m.auth_security_devices()} />
        <AccountTaskLink href="/security#connections" icon={Link2} title={m.auth_security_connections()} />
        <AccountTaskLink href="/activity" icon={History} title={activityMessages(locale).heading} />
      </nav>
      <nav className="auth-home-guide-group" aria-labelledby="auth-home-security-heading">
        <h2 id="auth-home-security-heading">
          <KeyRound size={20} aria-hidden="true" />
          {m.auth_home_security()}
        </h2>
        <AccountTaskLink href="/security#email" title={m.auth_security_email_change_heading()} />
        <AccountTaskLink href="/security#password" title={m.auth_security_change_password()} />
        <AccountTaskLink href="/security#passkeys" title={m.auth_security_passkeys_heading()} />
        <AccountTaskLink href="/security#authenticator" title={m.auth_factor_heading()} />
      </nav>

      <nav className="auth-home-guide-group" aria-labelledby="auth-home-apps-heading">
        <h2 id="auth-home-apps-heading">
          <MonitorSmartphone size={20} aria-hidden="true" />
          {m.auth_home_apps_group()}
        </h2>
        <AccountTaskLink href="/device" title={m.auth_device_heading()} />
        <AccountTaskLink href="/sharing" title={sharingMessages(locale).heading} />
        <AccountTaskLink href="/apps" title={appDirectoryMessages(locale).heading} />
        <AccountTaskLink href="/security#applications" title={m.auth_inventory_clients_heading()} />
        <AccountTaskLink href="/developers" title={m.auth_home_developers()} />
      </nav>

      <nav className="auth-home-guide-group" aria-labelledby="auth-home-settings-heading">
        <h2 id="auth-home-settings-heading">
          <UserRound size={20} aria-hidden="true" />
          {m.auth_home_settings_heading()}
        </h2>
        {website ? (
          <>
            <AccountTaskLink href={`${website}/settings#profile`} title={m.auth_home_profile()} />
            <AccountTaskLink href={`${website}/settings#account`} title={m.auth_home_settings()} />
          </>
        ) : null}
        <AccountTaskLink href="/account/rename" title={m.auth_home_rename()} />
        <AccountTaskLink href="/data" title={accountDataMessages(locale).heading} />
        <AccountTaskLink href="/privacy-contact" title={m.auth_privacy_contact_heading()} />
      </nav>

      <nav className="auth-home-guide-group" aria-labelledby="auth-home-accounts-heading">
        <h2 id="auth-home-accounts-heading">
          <UsersRound size={20} aria-hidden="true" />
          {m.auth_home_accounts_group()}
        </h2>
        {website ? <AccountTaskLink href={`${website}/accounts`} title={m.auth_home_directory()} /> : null}
        <AccountTaskLink
          href="/organizations/new"
          title={m.auth_home_organization()}
          description={m.auth_home_organization_description()}
        />
        <AccountTaskLink
          href="/automated/new"
          title={m.auth_home_automated()}
          description={m.auth_home_automated_description()}
        />
        <details className="auth-home-preparation">
          <NativeDisclosureSummary className="auth-disclosure">
            {m.auth_home_selection_heading()}
            <ChevronDown aria-hidden="true" size={16} />
          </NativeDisclosureSummary>
          <p>{m.auth_home_selection_description()}</p>
          <div className="auth-home-selection">
            <section aria-labelledby="auth-home-members-heading">
              <h3 id="auth-home-members-heading">{m.auth_home_members()}</h3>
              <p>{m.auth_home_members_description()}</p>
            </section>
            <section aria-labelledby="auth-home-org-delete-heading">
              <h3 id="auth-home-org-delete-heading">{m.auth_home_organization_delete()}</h3>
              <p>{m.auth_home_organization_delete_description()}</p>
            </section>
            <section aria-labelledby="auth-home-transfer-heading">
              <h3 id="auth-home-transfer-heading">{m.auth_home_transfer()}</h3>
              <p>{m.auth_home_transfer_description()}</p>
            </section>
            <section aria-labelledby="auth-home-opening-heading">
              <h3 id="auth-home-opening-heading">{m.auth_home_opening()}</h3>
              <p>{m.auth_home_opening_description()}</p>
            </section>
          </div>
        </details>
      </nav>

      <AccountTaskLink
        href="/account/delete"
        icon={Trash2}
        title={m.auth_home_delete()}
        description={m.auth_home_delete_description()}
        destructive
      />
    </div>
  );
}
