---
title: "Developer platform"
description: "Add a Save to REZICS link, register an app or check exactly what Sign in with REZICS shares."
---

A book site can let readers save a title to [Library](../personal/library.md) with a link.
An app that wants readers to sign in can register with REZICS Account. These options
have different setup and sharing rules. A general partner API is deferred beyond the
first public release.

## Add a save button

Open **Developer console** from Account and find **Create a Save to REZICS link** in the
developer guide. Search by title or paste a public Subject address. Check the exact edition,
choose a language, preview the destination and copy the link or HTML. No app registration
is required. Readers choose a status and visibility in REZICS. Your site receives no
confirmation of whether they saved it.

## Register an app

1. Choose **Personal apps** or **Manage organization apps** for a team. Check the publisher
   before you choose **New app**. The registration stays with that publisher.
2. Select a platform, enter its exact return address and choose the optional details the
   client can request. Use **Add client** for another platform or a different set of requests.
3. Test as the personal owner or a member of the publishing organization. For public review,
   supply a homepage, privacy policy and support page on the same HTTPS origin as the return
   address. Submit each client separately. Directory listing is optional.

## Review what an app receives

Sign-in gives the app an identifier specific to that app. The reader can separately approve
profile details, email or a snapshot of reading status for one book or edition. That snapshot
excludes notes, progress, history and future changes.

Use **Manage sharing** to stop sharing a category or **Security** to disconnect the app.
Previously saved copies can remain with the service. Removing an app from the public directory
leaves existing connections intact.
