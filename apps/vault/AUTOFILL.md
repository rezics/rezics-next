# Fill a saved login in Chromium

Run `bun run --cwd apps/vault build:extension` from the repository root. On the browser's extensions page,
enable developer mode and load `apps/vault/dist-extension` as an unpacked extension. Pin REZICS Vault
to the toolbar. Open its options to use the full manager without selecting a website. The extension has
its own local storage. Create a profile, import an encrypted backup or connect to an existing profile.

1. Save a **Login** with a username, password and complete HTTPS website URL.
2. Visit that website and bring the login fields into view. Click the Vault toolbar action or press **Alt+Shift+V**.
   You can reassign or remove the shortcut at `chrome://extensions/shortcuts`.
   On Android, choose **Extensions → REZICS Vault** from the sign-in page. Opening the manager
   from the three-dot menu does not request access to the page.
3. Unlock if needed. Select **Review login** for one match or **Choose a login** for several. Check the website, username and vault.
4. Choose **Fill login** to return to the website. Check the fields and submit the form yourself.

The website can read filled credentials immediately. Confirm only on a site you trust.

## Return after an interruption

If the page reloads or your request expires, check the website address beside **Return to tab**.
This action switches tabs without sending a login. Check the page and use the extension again
to request a fresh review. If the tab closed, moved to a different window or changed sites,
find the intended sign-in page yourself.

The shortcut lasts up to two minutes. It keeps only the tab number, HTTPS origin and deadline
in memory. Dismissing the notice, starting a new request or locking Vault clears the shortcut.

## Choose between matching accounts

Search by username, title, vault or folder. Search stays within the current HTTPS origin and
uses visible account details. Matching logins from all readable vaults are available. Check
the folder path and sharing information, especially when two vaults have the same name.
Read-only logins can be filled with confirmation. They cannot be edited from the site panel.

When two choices look alike, compare the short item and vault references with **Logins**.
You can search by a displayed prefix or the full ID. At review, hover over or focus a
reference to see its full value. Press it to copy. If in doubt, cancel and give the items
distinct names in Vault. **Back** returns to your search without sending anything to the site.

## Recover a deleted login

From the sign-in page, open Vault and choose **Review trash**. It lists deleted logins for
this HTTPS origin across the unlocked profile’s readable vaults. A missing login may be in
a different profile or in **Conflicts**. Blocked sites have no site recovery action.

1. Search by username, vault or folder. Check the profile, account and deletion time.
   If an active login has the same username, restoring keeps both.
2. Choose **Restore login** to return the selected password method to its original vault.
   If the whole account went to Trash, restore it from the manager first. A restore sends
   nothing to the site. Choose **Done** to stop here.
3. To sign in now, choose **Review restored login**, check the account and choose **Fill login**.
   If the page or request changed, open Vault from the website again.

This shortcut requires write access and no other readers or emergency contacts. For a shared
item, check who would receive the restored password in its original vault before restoring
from **Trash**. Search there with the first eight characters of the item ID or the full ID.
For read-only items, contact an editor. If Vault cannot recover a password, check **History**
in that vault. A permanently destroyed value cannot be recovered this way.

## First login on a new profile

From the sign-in page, open Vault. Sign in to your eligible REZICS Account and save to
**Personal**. To work offline without an account, choose a local profile, store the recovery
code and create a vault. Save its destruction code separately. If the original page request is
still active, choose **Add login for this site** and check the address. Setup never sends
credentials to the site. If the two-minute request expires, finish setup and open Vault again.
Locking or switching away from the original profile also ends the request.

## Complete a saved login

If Vault shows no matching login, check **Logins** before adding another. Choose **Incomplete
logins** to review missing details across your vaults. Search by title, username or vault.

1. Open the entry and check its readers. A Login and its password have separate permissions.
2. Check the username and address on the Login. Use a full address such as
   `https://mail.example.invalid:8443/login`. A bare host can stay in Vault for manual use.
3. In **Sign-in methods**, open the password and check the same username and origin.
   To add one, select **Password** and choose **Add method**. A login with a passkey
   can remain passwordless.

**Back to logins** keeps the search and filter. A complete login can still be blocked or
have an outdated password. A website request always needs separate review and confirmation.

## Save a login from a site

Open Vault from the website with the toolbar action or shortcut. Choose **Add login for this site**.
You can do this from Authenticator even when the current vault is read-only. Choose a destination
that allows new items, or choose **Create vault** for a separate one. If the current vault is the
only writable one and has no other readers or emergency contacts, Vault opens the editor directly.

Check the vault name and who can read the password before entering it. If two choices have the
same name and audience counts, compare the references beside the vaults. Choosing a destination leaves your
current vault unchanged. Vault takes only the exact HTTPS origin for the address and suggests the
hostname as the title. Enter your username and password in Vault, or choose **Generate password**.
Save only after reviewing the details. A generated password still needs to be set at the website.

If the same username is already saved for this exact origin, choose **Review saved logins**
to see usable matches, including read-only logins. Vault also warns you about unresolved
versions with this username across your vaults. Usernames
are case-sensitive. A different port is a different origin. Vault does not compare passwords.

- To update a writable match, check the vault, folder and readers. **Discard draft and edit**
  opens the existing login while the site request is active. No fields transfer from the
  draft. Enter the changes and save them in the original vault.
- To keep both, return to the draft, select **Save as a separate login** and save. Give the
  new entry a distinct title to make it easier to recognize. If the matches change, review
  them again. To resolve a conflict instead, cancel the draft and choose **Review conflicts**.

Saving a new login never overwrites a match or fills a website. If the receipt offers
**Review sign-up**, use it to check the login you just saved before [filling a sign-up form](#create-an-account-on-a-website).
You submit the form yourself. For an existing account, choose **Review sign-in** for one
match or **Choose a login** for several. **Add another login** starts a separate entry.

If the page changes or the fill request expires while you edit, you can
still save the draft for its original site. Check the original address and destination before
you save. **Login saved in Vault** confirms the save even when the page request has ended.
Choose **Done** and find the entry under **Logins**. To fill a sign-in form, open Vault from
the sign-in page again. A new page request cannot resume the old sign-up review.
Locking clears unsaved drafts. A change of vault access cancels the editor.

## Resolve a login edited in two windows

If you kept new versions separate, neither version can fill a form. Other accounts remain
available. Open Vault from the site and choose **Review conflicts**. Choose the account and
vault to open **Current versions** in Logins. A version may use a different site or port.

Compare the versions and choose **Review and merge** on the one to start from. Check the
website, username and readers before choosing **Save merged version**. The originals stay
in History. For a read-only login, ask someone with write access to resolve the conflict.

Saving a merge never fills a website. Only a login matching the current address can appear
in the ordinary chooser. If the page request ended, open Vault from the website again.

## Create an account on a website

1. Open the sign-up page and leave its username and password fields empty. Choose Vault
   from the toolbar and **Add login for this site**. Check the origin, destination and readers.
2. Enter the username or email in Vault and choose **Generate password**. Choose **Save**.
   Vault saves the login locally. The website has received nothing yet.
3. Choose **Review sign-up** for the login just saved. Check the website and username again.
   Choose **Fill sign-up form** only when the site should receive those details. Vault fills the
   username and new password, repeating the password in the confirmation field if present.
4. Check the form and submit it yourself. Saving a login does not create the account.
   If the site declines registration, review the saved entry before using it again.

The sign-up action lasts only for the request in which you saved the login. Editing it,
changing access or leaving the original document can remove the action. A new request
never resumes a previous sign-up. If the form is unsupported or the request expires,
open **Logins** in Vault and finish manually. **Fill login** is for returning users.

### If the website rejects the password

1. Check the website’s rules. Clear the username and both password fields yourself.
   Open Vault from the sign-up page again.
2. Select the login you just saved. Verify the website, username, vault and readers before
   choosing **Update password**. This changes an existing login. Check that you have the
   right account, especially if the website has already accepted the registration.
3. Open **Generator options**. Select a length from 12 to 64. Enter the punctuation the site
   accepts in **Allowed symbols**, or clear it for letters and digits only. Choose **Generate
   password** to apply the options to a new draft. Every result includes uppercase and
   lowercase letters, digits and at least one symbol if enabled. The next editor starts
   with the usual 24 characters and allowed symbols `-_`.
4. Choose **Save password**. Nothing goes to the website. For a mistake in a personal
   login, choose **Review undo** instead of filling.
5. To send this replacement, choose **Review sign-up**, check the details and choose
   **Fill sign-up form**. Only the unchanged password generated in this update has this
   shortcut. Typed edits and restored versions stay in Vault. Submit the form yourself.

## Update a saved login

After changing a password on the website, open Vault from that site and choose the matching
account. Check the full origin, username, vault, folder and readers. Choose **Update password**,
enter the new password in the empty field and choose **Save password**. Only the selected
password changes in Vault. The website path, username, notes, files and authenticator stay
with that login. Use **Edit login** for other changes or **Add login for this site** for a
separate account.

To sign in on the same page, choose **Review updated login**. Check the account and
choose **Fill login**. When several logins match, you can also return to this account
after **Done** or after saving other edits. Use **Back** to choose another account.
For identical choices, compare the references with **Logins**. You can search by
username and the first eight characters of either ID. If the request ended, reopen
Vault from the sign-in page.

If you chose the wrong personal login or the site rejected the change, use **Review undo**
on the save result. Check the account and the date of the previous version before choosing
**Restore password**. This saves only in Vault. To fill a form, review the login separately.

### Recover a password after leaving the site

1. If you’re back on the website, open Vault, select the login and choose **Update password**.
   Leave the new password field empty. You can also find the account directly in **Logins**
   by site and username. Check the vault and folder.
2. Choose **Recover password** on your personal login. Choose a version saved before the
   rejected change. The list skips unrelated edits to the login, labels and notes. Compare
   the dates and the number of password changes.
3. Check the site, username and selected date. Choose **Restore password** to save a new
   version with the earlier password and all current fields, including notes and authenticator.

This works offline after restarting. Recovery stops at a change of account or HTTPS origin,
deletion, unreadable version, merge or edit from another profile. For older history, shared
items, standby access or conflicts, review **History** in the original vault. Review the selected items, fields and current readers before restoring.

Restoring in Vault does not change a password on a website.

Editing requires write access to that item. Read-only and delegated sessions can still review
matches. If the site request expires while editing, finish saving in Vault and reopen Vault from
the site to fill. Each fill needs a fresh choice and confirmation. Vault never reads a password
from a website or submits a form.

## Block logins for a site

**Dismiss** ends the current request. To remember an exception, open Vault from an HTTPS page,
choose **Block site**, check the exact origin and confirm **Block logins**. This hides matching
accounts and stops adding, editing, restoring and filling from the site panel. You can still manage the
saved items directly in Vault. Subdomains and different ports have their own settings.

To check a saved login without opening the site, open **Logins**. Search for the account or
type `site blocked` to find affected entries. Open a login with a complete HTTPS address and
choose **Block site** or **Allow logins**. Check the address and Vault profile, then confirm.
If a website request is already open for that address, use its controls at the top of Vault.

The choice applies to all accounts on that exact origin across your vaults. You can change your
local preference even for a read-only login. This leaves shared items and other members’ settings
unchanged. Blocking closes site reviews and discards unsaved site edits. A saved change stays
in **Logins**. Allowing again gives you ordinary login choices. Choose the account again
before filling. If another window made several changes while this one was paused, Vault
may close a site review or discard an unsaved site edit even for a different address.
Manual item edits stay open.

To block a site with no saved login, under **Settings → Blocked sites**, enter a host
or HTTPS address and choose **Review site**. Check the exact HTTPS origin, including any
non-default port, before choosing **Block logins**. Paths, queries and fragments are discarded.
A bare host here means HTTPS. Stored logins still require an explicit HTTPS address for matching.
Search longer lists by host or port. Paste an HTTPS page address to find just its origin.

Choose **Allow logins** on the blocked panel or open **Settings → Blocked sites** in Vault to
remove an exception without visiting the website. Review the profile and address, then
confirm **Allow logins**. Allowing a site never fills it. Choose an account and confirm
each fill separately.

Only explicitly blocked origins enter the encrypted list for this local profile on this device.
The list stays out of sync and portable backups. Forgetting the profile removes its preferences.
If Vault cannot read the list, site actions stop. Lock and unlock to retry. If necessary,
**Reset blocked sites** in Settings clears all exceptions after confirmation.

The toolbar still requests the current document identity to identify a blocked site. Use
the browser's extension permissions to prevent that access altogether.

## Limits and cancellation

Vault matches the exact HTTPS origin, including the effective port. A subdomain needs its own login.
Deleted items and conflicting versions cannot be filled. A request expires in two minutes. Locking the
manager, dismissing the request or navigating, reloading or closing the target tab cancels it.

The form must be in the top-level document and post to the same origin. The username or email
and all password fields must be visible, editable, empty and able to accept the saved lengths.
For a returning user, Vault expects one username or email and one current password. For sign-up,
the site must mark the account with `autocomplete="username"` or `autocomplete="email"` and
one or two password inputs with `autocomplete="new-password"`. Vault declines mixed current and
new passwords, ambiguous forms, alternate submission destinations, embedded frames and multi-step logins.
Use the manager directly for unsupported forms.

The toolbar uses `activeTab` and `scripting` without persistent host permissions. The manager receives only
a temporary target description. The action reuses a manager in the website's window or opens one there.
Only that active manager can claim the pending request. Account and sync tabs stay separate.
After confirmation it writes the selected login directly in an isolated
script bound to the original document. The script reads no input values and returns only success or failure.
