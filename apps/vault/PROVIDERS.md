# Use Vault for website passkeys

Connect the same Vault profile on each device. Select a private vault for registration.
For account vaults, sign in to REZICS. On supported Android and Apple installations the
system picker uses your screen lock while you remain signed in. Disconnecting removes that
temporary binding unless you explicitly enrolled offline device unlock. In REZICS Browser
on Windows or macOS, **Verify on this device** checks your screen lock and matching Account
session. An existing device binding takes priority. If the device check is unavailable,
choose **Use backup password** or **Use master password** when one is configured.
On Linux, set a backup password for account vaults under **Protection on this device**
before opting in. Independent profiles use their own device lock or master password.
Every request needs fresh verification.

## Choose a provider

- In a regular REZICS Browser desktop profile, open **Vault passwords → Settings →
  Website passkeys → Use Vault for passkeys**. This replaces Chromium’s normal WebAuthn
  picker for supported websites. Choose **Use system picker** to resume using a security
  key, system credentials or conditional suggestions. [Toolbar password filling](AUTOFILL.md)
  continues to require a separate review.
- On Android 14 or later, install REZICS Vault and select it under **Passwords, passkeys
  and accounts**. Use the system credential picker in a supported browser. The signed
  Vault app has its own local installation, separate from the Browser component.
- On iOS 18 or later or macOS 15 or later, enable REZICS Vault in **AutoFill & Passwords**.
  Choose Vault from the password or passkey picker. iOS 26.2 or later can also offer
  password saving. On macOS, save website passwords in Vault. Password requests need
  an explicit HTTPS URL. The extension declines a domain-only password suggestion.

## Save a website password

When Android or iOS offers to save a password, check the website and username. Choose
**Update password** beside an exact private match or choose **New login** to keep a separate
account. Compare IDs when names repeat. Updating changes only that password and keeps its
history. Vault skips an unchanged password. For shared items, conflicting versions or
emergency access, review the change with its readers in the manager. Open Vault to publish
pending changes after saving.

## Register and use a passkey

1. Open account security on the website and choose to create a passkey.
2. Check the site and the relying party that will be allowed to use the passkey.
   An Apple request may identify only the relying party. Unlock the selected profile
   with the master password or device verification. Every request starts locked.
3. Choose a matching login or **New login**. Compare the vault and item IDs for accounts
   with the same name. A new login can start with this passkey alone. Choose **Create
   passkey** and check the result on the website. Its server may still reject registration.
4. Open Vault after a system provider save and wait for sync. The native picker commits to
   encrypted storage locally, including offline. The containing app publishes pending
   changes when it resumes. The desktop component also attempts sync during registration.
5. On the second device, open the same profile and sync. Start sign-in at the website,
   choose the passkey and verify locally. Review the account and choose **Sign in with
   passkey**. The website receives a signature over this request.

Each passkey has its own item and audience. Sharing one password grants no other
credential. If a site no longer accepts a passkey, sign in another way and register
a new one. Remove the old registration at the website and delete its Vault item.
Trash and history cannot restore a passkey. An old backup can still contain its key.
Deleting a Vault copy cannot revoke the website registration or another person’s copy.

## Provider boundaries

The desktop Browser component opts in to Chromium’s
[Web Authentication proxy](https://developer.chrome.com/docs/extensions/reference/api/webAuthenticationProxy).
Chromium validates the caller and supplies its origin and ancestor status. The service
worker opens one isolated Vault window for the live request. It uses no site script or URL
from the currently active tab. The Chromium patch leaves extension-local device verification
on the platform authenticator, respects blocked extensions on that site and excludes non-HTTPS
origins. REZICS Account and hosted Vault also keep the system picker so access to Vault never
depends on a passkey stored inside it. The standalone extension and hosted manager have no
WebAuthn proxy permission.

The [Android provider](https://developer.android.com/identity/sign-in/credential-provider)
accepts only system requests from browsers whose signing certificates match its allowlist.
The release Chrome fingerprint comes from [Google's privileged browser list](https://www.gstatic.com/gpm-passkeys-privileged-apps/apps.json).
A native app without a verified browser origin cannot request a website credential.
[Apple AutoFill](https://developer.apple.com/documentation/authenticationservices/ascredentialproviderviewcontroller)
supplies an authenticated relying party and client-data digest for passkeys. System pickers
publish no username list while Vault is locked.

The signed native provider interface has no network access. Each invocation opens an
independent custody session against the selected installation’s SQLite log. Device unlock
uses the host’s existing Keychain or Keystore binding. Changing the selected profile or
the reviewed revision invalidates the request. A canceled request sends no credential.
Interruption after the local commit can leave a registration the website never accepted.

Vault supports discoverable [WebAuthn](https://www.w3.org/TR/webauthn-3/) ES256 credentials,
none attestation and zero signature counters. Passkey matching checks the relying party
against the verified HTTPS host and excludes public and private suffixes. Password matching
requires the exact scheme, host and effective port. Desktop cross-origin frames, conditional
requests, physical security key requirements, mandatory large blobs and payment credentials
need the system picker. Private key bytes remain inside the encrypted credential, outside
ordinary item details and history previews.

## Build the system integrations

Use the [native prerequisites](development.md#run-a-client). The Tauri prebuild creates the provider interface
in `dist-provider`. Its three signed resources are packaged separately from the manager.

### Android

Set `REZICS_BROWSER_CERT_SHA256` to the colon-separated SHA-256 fingerprint of the
approved `org.rezics.browser` signing certificate before the Vault Android build. An absent
pin disables that browser. Never use a shared development keystore for a release.
The Android project includes the provider through the Vault mobile plugin manifest.
Enable the system provider separately on every device.

### Apple

Use Xcode 26.2 or later and the `xcodeproj` gem included with CocoaPods. Configure
`app.rezics.vault` and `app.rezics.vault.provider` for AutoFill Credential Provider,
a shared keychain group and the same app group. Set `APPLE_DEVELOPMENT_TEAM` to the
signing team. The app group defaults to `group.app.rezics.vault`. Set
`VAULT_PROVIDER_GROUP` if provisioning requires a different identifier. Use the same
version and build number as the host through `VAULT_VERSION` and `VAULT_BUILD_NUMBER`.
A provider-enabled Apple build keeps the local profile in the group container. Connect
or import directly into that installation.

For iOS, from `apps/vault`, generate the Tauri project, add the extension target once,
then build the app and its embedded provider together.

```sh
bun run tauri ios init
bun run mobile:icons
ruby src-tauri/apple-provider/configure.rb ios
bun run tauri ios build
```

For macOS, install the Rust desktop targets for the selected architectures. Set
`APPLE_SIGNING_IDENTITY` and `VAULT_HOST_PROFILE` to the signing identity and the
absolute path of the host provisioning profile. Provision the extension target in
Xcode. Run from `apps/vault` before packaging or notarizing the assembled app.

```sh
bun run tauri build --bundles app
sh src-tauri/apple-provider/embed-macos.sh "/absolute/path/to/REZICS Vault.app"
```

## Qualification

Use a disposable HTTPS relying party and two enrolled devices. Verify the registration
and assertion at the relying party, including the original challenge, origin, RP hash,
UV and user handle. Repeat with an excluded credential ID, a mismatched allow list,
a blocked site, an untrusted Android signing certificate, a canceled device prompt and
a changed profile during review. Check that two same-name accounts stay distinct.
Save offline, resume the host, wait for sync and use the passkey on the other device.
Revoke the credential at the website and confirm that a local copy cannot sign in.
Check the packaged extension’s entitlements, the platform memory budget during password
unlock and the shared storage selection on each supported OS before distributing a build.
