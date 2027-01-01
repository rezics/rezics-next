# Logins, authenticators and shared items

[Vault clients](README.md)

Check the [active profile](profiles.md#check-which-profile-is-open) before saving. For sign-in
requests from a website, see [Autofill](AUTOFILL.md).

## Find a saved login

In REZICS Browser, open **Vault passwords** from Workspace. On other clients, choose **Logins** in Vault.
Search all readable vaults together by title, username, host, vault or folder. Combine terms such as
a host and a team name. A login groups its visible sign-in methods. Passwords, passkeys and websites can also appear
separately.
It uses local summaries and excludes secrets, notes, URL paths and query parameters.
The sort button starts at **Title**. Choose **Vault** to keep results from each vault together, or
switch between **A to Z** and **Z to A**. Changing the order returns to the first page and keeps
your search and filters.

Use **Incomplete logins** to look for missing details. A passwordless login with a visible
passkey needs no password. Check the username and HTTPS address on the account and on its
password. Use **Edit** on the relevant item or choose **Add method** for a new credential.
Changing an account never redirects its existing credentials to another site. See
[Complete a saved login](AUTOFILL.md#complete-a-saved-login).

Open a result to check its vault and readers. Editing stays in that vault. Read-only items have no edit
action. Use **Back to logins** to keep your search or **All items** to browse that vault.
If the account, site and vault look alike, check the short item and vault references on the row.
You can include a reference in the search and compare it again while editing.
Try [two identical logins](https://storybook.rezics.dev/vault/?path=/story/everyday--identical-logins)
with the sample query `mina 000001f6`.

**New item** starts with Login selected. Review where the new item will be stored and who can read it.
Locking or restarting clears the search and any unsaved draft. Nothing from the list is sent to a site.
Open **Sign-in methods** to review an account's passwords, passkeys, authenticator and other
credentials. Each has its own readers and history. Sharing the Login alone shares its account
details, including any notes and files. To share a single password, select that password in
Access. If you have several passwords, open one before choosing **Update password**
to change only its saved password. For a personal login, **Review undo** is available after saving.
Later, choose **Recover password** on the item to review recent versions by date and restore just
the password. This also works offline after a restart.
See [Update a saved login](AUTOFILL.md#update-a-saved-login) for recovery limits and
[Fill a saved login in Chromium](AUTOFILL.md) for explicit website requests.
In REZICS Browser, search for `site blocked` in **Logins** to find logins affected by a
[site exception](AUTOFILL.md#block-logins-for-a-site). You can change that local preference
from a saved login without visiting the website.

When [creating an account](AUTOFILL.md#create-an-account-on-a-website), save the login and
review the separate sign-up action before filling the new password and confirmation.

## Organize a vault

Choose **All items** and narrow the list by type. A login can have several credentials. Search,
folder and tag results keep matching credentials accessible individually. **Files** includes
items with attached files. Choose **Save filter** to keep the search and optionally require
a personal tag, a favorite or a login without a visible passkey. Results reflect current access
in this vault. An absent passkey says nothing about the site’s support for passkeys.

With two or more results, choose **Title** to switch between **A to Z** and **Z to A**.
The list returns to the first page and keeps folders ahead of items. Saved filters keep
the matching criteria only.

For similar names, compare the account, website host and folder paths. **My folder**
and **Shared folder** can have the same name. If the rows still look alike, compare the
short **Item** references beside their titles. Check that reference again in the item
details or the organization dialog. On a phone, **Back to items** returns to the same row
while it remains in the results.

To find that item again, enter the reference in **Search items**, for example
`Item 0000001f-15cf`. Start with at least eight characters of the **Item ID** and
keep the hyphens. If several IDs match, enter more of the reference or compare the
rows before opening one. You can also combine a bare prefix with a name or site,
as in `portal 0000001f`. A bare prefix can also match ordinary text.

Search stays in the current vault and respects the selected folder, tag, type or saved
filter. **Clear search** keeps those choices. To look more widely, choose **All items**
and **All types**. For a deleted item, open **Trash**.

Choose the tag icon (**Organize for me**) in **All items** to file an item without opening
its contents. For conflicting versions, open the item to review them first. You can also
choose **Organize** in the details. Mark a favorite, assign a personal folder or apply
several tags. This works with read-only shares and offline. If you move an item out of a
folder you searched for, clear the search to see it again.

**Folders** and **Tags** open your personal lists first. To change a label for the team,
choose **Shared**.
Choose **Organize for everyone** on an item to change its shared folder or tags. Only
vault-wide editors can publish these changes. A label never grants access.
If two tags or folder paths have the same name, compare the short IDs in the list and
the chooser. Paste the ID into **Search tags** or **Search folders** to find it again.

Each profile keeps its personal organization in a separate, owner-only encrypted log. Personal
changes sync with that profile and remain outside the shared vault’s history. Adding a tag
never updates the password or uploads an attachment. Concurrent moves can produce a
**Location conflict**. In **Conflicts**, open the item or folder, choose **Repair** or
**Repair location**, then choose an available parent or **No folder**.

Editing a tag changes its name everywhere in that list. Deleting the tag keeps the items.
A saved filter referencing a deleted tag stays empty until you change its criteria.
To permanently erase a label’s earlier versions too, select that option when deleting it.
For personal labels, save the **Personal organization destruction code** from **Settings**
on the installation that created the private log. If two devices organize offline before the
first sync, only the first published log’s code applies after sync. Keep a separate copy.
Shared labels require the vault owner’s destruction code. Earlier exports may retain the old names.

## Open Authenticator

Choose **Authenticator** or bookmark the web app with `#authenticator` appended to its address.
Unlock once to see standalone codes and codes attached to logins and other items in your vaults.
Search by account, site, vault or folder. Select the digits to copy the current code. Open the
account name to edit its source item. Choose **Title** beside the account count to reverse the
order across all matching pages or sort by **Vault** when browsing across vaults.
**Back to Authenticator** keeps the search, filters and order.

Choose **Folders** to browse or move a folder. Its Authenticator shortcut includes subfolders.
From Authenticator, select a vault and use **New folder** to create a folder under the current
filter. **Add code** starts in the selected folder. To link a code to an existing login, choose
**Authenticator** in **Sign-in methods**, then **Add method**. Check its own placement
and readers. A code embedded in another type of item stays with that item.

Review the vault name and how many other profiles have access beside **Save**. If sharing changes while
you edit, check the new audience before saving. When adding a code, you can choose another writable vault
without retyping the setup key. Pick the folder and any related items again in the new vault.
After saving, the account appears in Authenticator and **All items** opens the chosen vault.

By default a setup key follows its item through sync, sharing and encrypted backups. Anyone
with the key can generate codes. Choose **Keep setup key only on this device** when adding
or editing a code to exclude the key from all three. The login, password, code settings and
other fields still travel with the item. On other installations, including a restored backup,
the account appears without a usable code. Clearing browser or app data, removing the local
profile or losing the device loses the local key. Save the provider’s recovery codes separately.

Turning this option off requires entering a setup key again. Earlier shared copies, history and
backups can still hold a key you previously synced. Replace it at the provider if it must stay local.

## Add items and attachments

Add items. Use [folders and tags](#organize-a-vault) or link related items. For an authenticator, enter the Base32
key manually or choose **Import setup link** and paste an `otpauth://totp/` link. Review the account,
issuer, algorithm, digits and period locally before saving. Treat the link like a password. Store
recovery codes one per line and mark each used code. The count tracks the codes you have
marked in Vault. Request replacements from the service when you run out.
For an **Attachment**, choose a file below the title. On another item, use **Attach file**.
Review the full filename and size. Canceling the picker keeps your selection. **Undo replacement**
returns to the saved file. An attachment item needs a file, while other items let you remove
the file and keep the item. Changes take effect on **Save**.
Keep private keys separate from certificate chains. Exported attachments and copied values are plaintext.
**Save decrypted file** creates a copy that remains readable after Vault locks. In REZICS Browser,
choose a private destination and use a new name to keep an existing file. Vault checks the saved
bytes when the system save picker is available. If verification fails, check for a partial file
before retrying. With a browser download, check the download list for the result.

## When an edit is interrupted

After four idle minutes, the editor warns that Vault is about to lock. Keep editing or
save before the five-minute limit. Locking clears the draft. Unlock the same profile
and check the saved item before starting again, especially if you already changed a
password on a website. For a browser login, open Vault again from the original site.
A new request and confirmation are required. The warning does not extend website access.

## Share and revoke access

Open **Access and activity** (**Access** on narrow screens). The activity log loads for the
connected owner of a synced vault. Choose **Load more** for another page. Pick a previous recipient by the
item they can access, or choose **Use recipient** on an existing share. Selecting a recipient
clears the scope and permissions. For someone new, ask for their profile ID from **Settings**
under **Profile and verification keys** on the same server. Choose **Use another profile**
if you already have recipients.
Choose one item or the entire vault and set the permissions. For similar items, check the site,
username and folder. If those details also match, compare the reference with **Version details**
in **All items**. Hover or focus for the full value, or press to copy it.
Choose **Review access** and compare the profile and both public keys with the recipient over
a separate channel. Editing and earlier versions are independent choices. If the item changes during
review, close and review it again. Check the result under **People with access**. Verify the
recipient before revoking a share. Revocation stops future delivery for that share.
A separate share can still provide access.
When a grant changes, unrelated edits continue syncing. Choose **Recover unpublished edits**
to copy blocked edits and their dependent drafts into a new private vault.

## Merge or restore changes

Under **Conflicts**, review each version and merge from a selected version or keep a deletion.
If another edit arrives while you type, review the versions below your draft. **Keep new versions
separate** saves your draft alongside later changes. **Merge all current versions** replaces the
reviewed versions with your draft. A further edit asks you to choose again. **History**
filters commits by item, author and device. Choose a commit or local time. The time stays fixed as
offline edits get their server timestamps. Compare the complete vault at
that point with the current state, including trash. Open **Compare versions** on several items to keep
their differences in view. **Hide versions** closes that item alone. Choose **Restore individual fields** to
keep a newer title while bringing back earlier notes or a file. Review the proposed changes
and current recipients before restoring items or a whole vault. Newly added readers can
receive an old value. Whole-vault restore keeps newer items unless you include them.
**Undo** applies to a single operation and preserves later changes. Both create new history.

## Trash and permanent erasure

When moving a login to Trash, review the listed methods. You can return methods moved in
the same operation along with the login. A removed passkey needs a new registration.
Recovery codes already marked used stay used. Vault cannot roll back changes at a website.
Permanent erasure of a superseded version, item or vault needs the owner's destruction code.
Other copies and exports can survive.

See [server backup custody](../../services/vault/README.md) and [recovery](recovery.md).
