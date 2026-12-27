---
title: "Developer platform"
description: "Add a Save to REZICS link, register a sign-in client or check what a connected app can learn."
---

A bookseller can help readers save an edition without knowing who saved it.
An app can also offer **Sign in with REZICS** and ask a reader to share one
reading status. These connections are independent. A general partner API is
deferred beyond the first public release.

## Add a save button

Open **Developer console** in [Account](accounts.md) and choose **Create a Save
to REZICS link** in the developer guide. Search by title or paste a public
[Subject](../knowledge/catalogue.md) address. Check the edition, language and
ISBN. Choose the link language, preview the destination and copy the link or HTML.
Changing the link language leaves the selected edition in place.

No app registration is required. The reader chooses a status and visibility and
confirms in [Library](../personal/library.md). Your site gets no confirmation.
A click count can tell you how often people followed the link, never how many
saved the book.

## Register an app

1. Choose **Personal apps** or **Manage organization apps** for a team. Check
   the [publisher](organizations.md) before selecting **New app**. Registrations
   stay with the original publisher.
2. Select a platform, enter the exact return address and choose the optional
   details this client can request. Use **Add client** for another platform or
   a different set of permissions.
3. Test as the personal owner or a member of the publishing organization. The
   guide offers **Try a local sign-in**. For public access, choose **Submit for review**
   for each client. Supply a homepage, privacy policy and support
   page on the same HTTPS origin as its return address. Directory listing is optional.

## Review what an app receives

Sign-in gives the app an identifier specific to that app. You can decline every
optional request and still sign in. Approve profile details, email or one
book's reading status separately. A status snapshot contains the book or edition
ID, type and current state. It excludes notes, progress, history and later changes.

An app can retrieve approved details for up to five minutes. Use **Manage sharing**
to stop sharing a category or **Security** to disconnect the app. Copies the service
already received can remain there. Removing an app from the public directory
leaves existing connections intact.
