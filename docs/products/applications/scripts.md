---
title: "REZICS Scripts"
description: "Inspect a user script, choose the sites it can run on and decide whether to update it."
---

Scripts is a separate extension in development for Chrome 138 or later. Its
manager works locally without an account, [Connect](connect.md) or [Vault](vault.md).
You can use bundled examples or import a UTF-8 `.user.js` file up to 64 KiB.
Importing adds a release for review without running it.

## Find a script

Open **Installed** and type a name, namespace, author, version or saved site.
Combine words to narrow the list. Choose **Updates available**, **Disabled** or
**Could not start** to review just those installations. A disabled script can
still have saved sites. When names repeat, check the namespace and version.

**Catalogue** searches every local release, including sites a release requests
that you haven't selected. Each result opens the newest matching version.
Search for an older version or open the other versions in its details. A newer
version here means it is already in the local catalogue.

## Keep or discard a draft

The manager keeps one draft in this tab. You can visit **Catalogue** or
the **SDK reference** while you write. Choose **Draft** or edit the same
release to resume. Save work you want to keep before closing or reloading
the tab.

When you see **Unsaved changes**, Scripts asks before replacing or
discarding the draft. If two files share a name, compare their namespaces
and versions in the prompt. Choose **Keep editing** or press Escape to
return to your selection. Untouched drafts and drafts restored to their
opening text need no confirmation.

- **Clear editor** starts a blank draft. **Use starter** fills an empty editor.
- **Discard draft** returns to the saved release in Catalogue if it still
  exists. A new draft returns to the catalogue list.
- **Discard and open** replaces the draft with the selected release.

These choices leave saved releases and installations alone. **Save and review**
adds a local release for inspection. If saving fails, the draft stays open.

## Correct a rejected save

If another file already uses your version, choose **Compare headers**.
Even when the headers match, a change below them needs a new version.
**View saved** opens the exact release. Choose **Draft** to return.

For an update, keep the name and namespace. Choose **Edit @version** and
type an unused three-part number above the latest version. For example,
if you edited 1.9.0 and 1.10.0 already exists, you could use 1.10.1.
Choose **Save and review** again and check the new local release.

If the version line is missing, **Go to header end** places the cursor
before the closing marker. Add the version on its own line. If the
header has two versions, **Select extra @version** highlights the second
line. Check which value to keep before deleting it.

If the catalogue changed, choose **Reload catalogue**. This keeps your
edits and checks what is saved now. Review a changed or missing original
before saving again. To leave without saving, use **Discard draft**.

## Try a reading-time estimate

1. Open the manager from the toolbar. In **Catalogue**, select **Reading time**,
   version 1.0.0. Inspect the source and requested sites. A script can read private
   page content and act on a site you allow.
2. Enable **Allow User Scripts** in the extension's browser settings. Reopen the
   manager, select `en.wikipedia.org` and install the release. Reload an article
   to see the estimate.
3. Choose **Review update** and compare the installed and proposed versions,
   code and permissions. Select sites again, including any marked **Saved**
   that you want to keep. Check which sites would lose access before replacing.
   **Cancel** returns to the installed version without changing it.
4. Replacing a version, even with an older one, clears that installation's
   saved values and pending requests. Finish requests you need first.
   The previous release stays in Catalogue. A disabled script stays disabled.

In **Installed**, disable a script to pause it, revoke a site or uninstall the
script. Uninstalling also clears saved values and pending requests. Reload open
pages to clear code and changes already running there.

## Check a community release

Where public [package releases](../creation/distribution.md) are available, search
**Community** by title or paste the release link or exact ID. Use **Next releases** to browse more
matches. **Review file evidence** opens one release. **Next locations** shows more sources and
**Back to results** returns to the same match. Scripts sends the query or ID and page position
to REZICS without your session cookies. Follow the publisher's link to get the file. Select
it on the same result to check its version and contents against the recorded
release. A match identifies the file. Review the source before installing it.

Scripts never installs updates automatically. If a script requests a Library
lookup or note transfer, review it in **Requests**. You finish a save on the
[website](web.md).
