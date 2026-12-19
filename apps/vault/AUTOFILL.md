# Fill a saved login in Chromium

Run `bun run --cwd apps/vault build:extension` from the repository root. On the browser's extensions page,
enable developer mode and load `apps/vault/dist-extension` as an unpacked extension. Pin REZICS Vault
to the toolbar. Open its options to use the full manager without selecting a website. The extension has
its own local storage. Create a profile, import an encrypted backup or connect to an existing profile.

1. Save a **Login** with a username, password and complete HTTPS website URL.
2. Visit that website and bring the login fields into view. Click the Vault toolbar action or press **Alt+Shift+V**.
   You can reassign or remove the shortcut at `chrome://extensions/shortcuts`.
3. Unlock if needed. Choose the saved login in the manager. Review the origin, username and vault.
4. Choose **Fill login** to return to the website. Check the fields and submit the form yourself.

The website can read filled credentials immediately. Confirm only on a site you trust.

## Limits and cancellation

Vault matches the exact HTTPS origin, including the effective port. A subdomain needs its own login.
Deleted items and conflicting versions do not appear. A request expires in two minutes. Locking the
manager, dismissing the request or navigating, reloading or closing the target tab cancels it.

The form must be in the top-level document, post to the same origin and have one visible, editable
username or email input and one current-password input. Vault declines ambiguous forms, alternate
submission destinations, embedded frames and multi-step logins. Use the manager directly for unsupported forms.

The toolbar uses `activeTab` and `scripting` without persistent host permissions. The manager receives only
a temporary target description. After confirmation it writes the selected login directly in an isolated
script bound to the original document. The script reads no input values and returns only success or failure.
