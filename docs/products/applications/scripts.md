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
**Community** by title or exact release ID. Only the query or ID goes to REZICS,
without your session cookies. Follow the publisher's link to get the file. Select
it on the same result to check its version and contents against the recorded
release. A match identifies the file. Review the source before installing it.

Scripts never installs updates automatically. If a script requests a Library
lookup or note transfer, review it in **Requests**. You finish a save on the
[website](web.md).
