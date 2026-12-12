import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from './paraglide/messages.js';
import './account-home-guide.css';

/** Public review navigation. Private identity and native command advice stay with their owners. */
export function AccountHomeGuide() {
  return (
    <div className="auth-home-guide">
      <section className="auth-home-guide-group" aria-labelledby="auth-home-settings-heading">
        <h2 id="auth-home-settings-heading">{m.auth_home_settings_heading()}</h2>
        <nav aria-labelledby="auth-home-settings-heading">
          <a className="auth-home-link" href="/security">
            <strong>{m.auth_home_security()}</strong>
            <small>{m.auth_home_security_description()}</small>
          </a>
          <a className="auth-home-link" href="/account/rename">
            <strong>{m.auth_home_rename()}</strong>
          </a>
          <a className="auth-home-link" href="/privacy-contact">
            <strong>{m.auth_privacy_contact_heading()}</strong>
          </a>
          <a className="auth-home-link auth-home-delete" href="/account/delete">
            <strong>{m.auth_home_delete()}</strong>
            <small>{m.auth_home_delete_description()}</small>
          </a>
        </nav>
      </section>

      <section className="auth-home-guide-group" aria-labelledby="auth-home-accounts-heading">
        <h2 id="auth-home-accounts-heading">{m.auth_home_accounts_group()}</h2>
        <nav aria-labelledby="auth-home-accounts-heading">
          <a className="auth-home-link" href="/organizations/new">
            <strong>{m.auth_home_organization()}</strong>
            <small>{m.auth_home_organization_description()}</small>
          </a>
          <a className="auth-home-link" href="/automated/new">
            <strong>{m.auth_home_automated()}</strong>
            <small>{m.auth_home_automated_description()}</small>
          </a>
        </nav>
      </section>

      <details className="auth-home-preparation">
        <NativeDisclosureSummary className="auth-disclosure">
          {m.auth_home_selection_heading()}
        </NativeDisclosureSummary>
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
