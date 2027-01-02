---
title: "REZICS Account"
description: "Create an account, recover access and review the devices and apps connected to you."
---

REZICS Account is the sign-in and recovery service. It can open independently of
the [main website](../applications/web.md). Use it to check who is signed in and
what you have authorized. Use your [public profile](profiles.md) to choose how
readers recognize your work. Both are part of the first public release plan.

## Create an account

Choose **Create an account** and enter your handle and email. A new handle uses
3 to 64 letters from A to Z, digits, underscores or hyphens. Start and end with
a letter or digit. Uppercase and lowercase spellings share one name.

- **Passwordless sign-up** starts with an emailed code. Save your Account recovery
  key offline, confirm it, create and try your passkey, then set up your first
  approval device. Use the sign-in link after setup.
- **Use a password instead** opens Standard sign-up. Enter and confirm a password.

Keep the Account recovery key somewhere you can reach when your devices and
[Vault](../applications/vault.md) are unavailable. The key cannot unlock Vault.

## Review a sign-in or recover access

Open **Security → Recent security activity** to check the latest events first.
If [two events share a clock time](https://storybook.rezics.dev/account/?path=/story/pages-account-security-activity--clock-change),
compare their dates and GMT offsets. **Mark reviewed** clears the alert and
keeps the events available. Sessions and permissions stay active.

If you don't recognize an event, check **Devices and sessions** and
**Connected apps**. For an app without a name, check its client identifier and
[review what it can access](developers.md#review-what-an-app-receives) before
removing a permission. Try opening **account-tools** in the
[example list of connected apps](https://storybook.rezics.dev/account/?path=/story/pages-account-consent-permissions--review-unnamed-applications).

If you lose every approval device, choose **Recover access**. Recovery with an
Account key takes at least 72 hours. Return with the original key and repeat the
verification. You can cancel a pending request in Security while signed in.
Replacing your credentials ends existing sessions.

## Restore something you deleted

On the website, open **Settings → Account → Trash**. Select an item to preview it or
choose several to restore. Each item shows when its 30-day recovery window ends.
Check who could see a restored item. A restored public post may be visible again.
Existing restrictions still apply.

**Remove from Trash** and **Empty Trash** end your access early. When time runs out,
the same thing happens automatically. REZICS keeps the original. If staff return
an item to your Trash, you have 30 days to decide whether to restore it.

Deleting a comment leaves its replies in place. Removing your own contribution to
a shared catalogue entry leaves the entry and other people's work in place.

## Get your data before leaving

Download sign-in and app records from Account. On the website, open **Settings →
Account → Download my data** for your profile, preferences and watches. Export
Library and Collections separately where available.

Review [organization](organizations.md) ownership,
[automated accounts](automated-accounts.md) and apps you own before choosing
**Review account deletion**. Deletion is permanent. Apps you still own lose
access, and some public contributions can remain credited to **Deleted account**.
