# Developer console

On [Account](README.md#account-home), open **Developer console** or visit `/developers`. Sign-in returns to that
fixed page without an app selector. The current account owns the registrations shown. The technical account ID
lets a developer check the owner before creating an app. The [developer guide](src/developer-guide.tsx) at
`/developers#guide` stays available while signed out. Open **Try a local sign-in** to download the standalone
`server.ts` example, with the callback and Bun commands beside it. The build packages the example as
public text. No session data, application identifier or deployment secret is embedded in that file.

**New app** registers the first public client. **Add client** keeps the app ID and name and registers another
web, desktop or mobile client with its own redirect URI. Group by app ID even when names coincide. Repeated
platforms are allowed. Each active app needs its own name. Only apps with active clients accept additions.

The redirect URI must be unique among active clients within its app. Use canonical HTTPS or loopback HTTP,
at most 512 characters, without credentials, a query or a fragment. A bare origin receives its trailing slash.
Use the exact registered URI at sign-in. The issuer is the current origin followed by `/connect`. Discovery is at
`/connect/.well-known/openid-configuration`. Follow the [working sign-in example](../../examples/connect/README.md)
to set up a local callback and validate the returned identity.

For a catalogue or book page, use [Save to REZICS](../web/save-to-rezics.md). It opens a private review for the
reader. The publisher needs no app registration or sign-in client.

## Read one book’s status offline

Open **Read one book’s status** at `/developers#reading-status` and download the HTML example in your current
interface language. In the Library controls for a saved book or edition, choose
[Export this book’s reading status](../web/src/library/README.md#export-one-books-reading-status).
Review the contents and download the JSON. Open the HTML file locally and select the JSON to preview it.

The [example and file format](../../examples/connect/README.md#preview-a-reading-status-offline) work
without sign-in, automatic sharing or account linking. The file is an editable statement about one subject.
The reader gets no Connect permissions and makes no UserInfo request.

## Choose optional scopes

Every sign-in request must include `openid`. This is enough to identify the account by its app-specific
`sub`. **New app** and **Add client** start with both optional scopes off. Declare only what each client needs.
These choices are permanent for that client. Register another client to change them.

| Optional scope | Fields available from UserInfo after approval                       |
| -------------- | ------------------------------------------------------------------- |
| `profile`      | Display name (`name`), public handle (`preferred_username`) or both |
| `email`        | Email address (`email`) and verification status (`email_verified`)  |

**Configured scopes** shows everything the client can request. For example, a client registered for both
options can request `scope=openid profile` when it only needs a display name. Each person can allow or decline
each requested option separately at every sign-in. Handle missing fields even after a successful sign-in.

Read approved fields from `GET /connect/userinfo` for up to five minutes from approval. People can revoke
access earlier at `/sharing`. The ID token omits optional fields. REZICS issues no refresh token.

Below the client list, open **Download sign-in and app data** at `/data` and choose **Developer registrations**.
Each client’s `claims` array lists the optional scopes it can request, with `profile` before `email` when both
are present. An empty array means sign-in alone. This file excludes personal values shared during sign-in.

## Publish a client

Only the owner can test a new client. To open sign-in to others, register an HTTPS redirect on a public domain
you control. Loopback addresses, IP addresses and local hostnames are for testing only.

1. Choose **Submit for review** on the client. Provide a homepage, privacy policy and support page. Each URL
   must use the exact HTTPS origin of the redirect, including the port. Use canonical URLs without credentials,
   queries or fragments. Each can contain up to 256 characters including the slash added to a bare origin.
2. Choose whether to list this client in the public **App directory** at `/apps`. Each submission starts with
   listing off. After approval, people see all three links during sign-in even if the client is unlisted.
3. Confirm the submission. The console shows the exact links and directory preference while
   [operator review](../../services/auth/review-apps.md) is pending. Approval covers one client at a time.

If REZICS requests changes, the client returns to testing with the review reason. Choose **Revise and resubmit**
to correct the previous links and choose the directory preference again. Register a new client if the redirect
must change. Suspension permanently retires a published client and leaves the reason visible.

**Remove listing** keeps the published client available for sign-in. Another listed client can keep the same app
visible in the directory. **Retire client** permanently stops new sign-ins. Both actions require confirmation.
Retired clients still count toward the account limit of 32. Registration grants no access to another account.
Review personal grants in [Security](README.md#security). Team and key management are outside this console.

## Returning to a sign-in review

A fresh review shows the registered callback and the account that would sign in. Switching accounts restarts
review. Returning from the browser cache while a decision is in flight never resubmits it. If an approval was
sent and its response is missing, visit Security to review current connections. Restart the sign-in at the
requesting service when needed.

## Interaction and disclosure

- One same-origin JSON `POST /developer/apps` with `action: "list"` loads the account and clients on mount,
  persisted page return or explicit refresh. Each creation, submission, listing removal or retirement sends
  one POST bound to that account. Its response includes the updated list. The browser waits at most five
  seconds through the bounded 96 KiB reply, with no polling, automatic resubmission or per-client reads.
- A mutation acknowledgement must identify the reviewed account and the matching client in the expected
  state, including the declared scopes, exact links, listing preference and cleared feedback. An ambiguous,
  lost or malformed response leaves an unknown result. Clear the private view, offer a fresh list read and
  keep a generic warning separate from current state. A refresh cannot settle a previous send. Signing out,
  access loss and conflicting updates require fresh review.
- Page departure clears private display and draft fields and retires pending callbacks. Returning never restores
  an earlier form or confirmation. Changing interface language preserves the active form and sends no request.
- At phone and desktop widths, check that long names, IDs and URLs wrap and are selectable. A keyboard
  user can create a second client under the intended app, cancel retirement or confirm the exact client and
  find the resulting status without losing the surrounding list.
