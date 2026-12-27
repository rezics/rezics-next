# Developer console

On [Account](home.md#account-home), open **Developer console** or visit `/developers` for **Personal apps**.
Open **Account details** to check the signed-in account before registering a client.
The [developer guide](src/developer-guide.tsx) at
`/developers#guide` stays available while signed out. Open **Try a local sign-in** to download the standalone
`server.ts` example, with the callback and Bun commands beside it. The build packages the example as
public text. No session data, application identifier or deployment secret is embedded in that file.

## Offer a save link

Choose **Create a Save to REZICS link** at the top of the guide. You can also
[open the generator directly](https://rezics.com/en/save) without signing in or registering an app.
For a book with multiple editions, check the format, publication date and ISBN on the
[public destination](../web/save-to-rezics.md) before copying. Changing the link language keeps
the selected edition. Readers decide whether to save it. Your site receives no confirmation.

For example, a French shop selling an English hardback can choose that hardback and set
**Link language** to French. Preview the destination in a new tab. The label should read
**Enregistrer dans REZICS** and the ISBN should still match the English hardback. Return to the
generator and choose **Copy link** for an existing button or **Copy HTML** for a new link.

### Why offer a plain link?

[Google Books static links](https://developers.google.com/books/docs/static-links) distinguish a title search
from a link to a particular edition. [Telegram’s sharing button](https://core.telegram.org/widgets/share)
shows the generated embed alongside a preview and documents a separate URL for custom buttons. The person
following the link still chooses where to send it.

[Sharingbuttons.io](https://sharingbuttons.io/) renders a [sample page](https://github.com/mxstbr/sharingbuttons.io/blob/fd33ca574eeb3e59236ef2eba3ab21391ad495f6/js/components/GeneratorPreview.react.js)
and makes the generated [HTML and CSS selectable](https://github.com/mxstbr/sharingbuttons.io/blob/fd33ca574eeb3e59236ef2eba3ab21391ad495f6/js/components/GeneratorCode.react.js).
[Shariff](https://github.com/heiseonline/shariff/blob/e990102d0ed26763522e3044e309985c60ef529f/README.md) separates the language and URL settings, can infer
a URL from the current page and offers counts through an optional backend.

Keep the public action ahead of client setup, including for signed-out publishers. Link directly to
the [generator](../web/src/routes/save.tsx) in the current language. It can show the verified edition
and generate a plain anchor without a widget script or a separate stylesheet. Inferring the target
from a title or the publisher’s page could select the wrong edition. A click count would tell the
publisher nothing about the reader’s final choice.

## Choose a publisher

Personal apps belong to the signed-in account. On the organization’s membership page, owners can open
**Organization apps** directly from the named organization. In the developer console, **Manage accounts**
opens the website, where you can choose **Manage organization apps** for an organization you own.
If you already have its ID, expand **Organization apps** in the console, enter the organization’s lowercase,
hyphenated UUID and choose **Open organization**. The organization URL is
`/developers?organization_id=<uuid>`. It selects one organization without granting access. An invalid or
ambiguous selection shows the ID form and loads no apps. **Personal apps** returns to your own registrations.

Management requires a current organization owner signed in recently with `account:manage`. If prompted, verify
your identity and review the organization again. Check its handle and expand **Account details** to see
which person will make the change. Each registration stays with its original publisher. Organization apps remain
with the organization when the person who registered them leaves. Current members can test the organization’s
clients before publication. The sign-in review and public directory identify the publishing organization.

## Register a client

**New app** registers the first public client. **Add client** keeps the app ID and name and registers another
web, desktop or mobile client with its own redirect URI. Repeated platforms are allowed. Each active app needs
its own name. Only apps with active clients accept additions.

An active app can have the same name as a retired one. Use the short code beside each app name to tell them
apart. Select the code to copy the complete app ID. For sign-in configuration, copy the full **Client identifier**
shown beside the registered redirect URI. If copying fails, the exact value stays available to select manually.

The redirect URI must be unique among active clients within its app. Use canonical HTTPS or loopback HTTP,
at most 512 characters, without credentials, a query or a fragment. A bare origin receives its trailing slash.
Use the exact registered URI at sign-in. The issuer is the current origin followed by `/connect`. Discovery is at
`/connect/.well-known/openid-configuration`. Follow the [working sign-in example](../../examples/connect/README.md)
to set up a local callback and validate the returned identity.

## Read one book’s status offline

Open **Read one book’s status** at `/developers#reading-status` and download the HTML example in your current
interface language. In the Library controls for a saved book or edition, choose
[Export this book’s reading status](../web/src/library/records.md#export-one-books-reading-status).
Review the contents and download the JSON. Open the HTML file locally and select the JSON to preview it.

The [example and file format](../../examples/connect/README.md#preview-a-reading-status-offline) work
without sign-in, automatic sharing or account linking. The file is an editable statement about one subject.
The reader gets no Connect permissions and makes no UserInfo request.

## Choose optional scopes

Every sign-in request must include `openid`. This is enough to identify the account by its app-specific
`sub`. **New app** and **Add client** start with all optional scopes off. Declare only what each client needs.
These choices are permanent for that client. Register another client to change them.

| Optional scope   | Fields available from UserInfo after approval                                   |
| ---------------- | ------------------------------------------------------------------------------- |
| `profile`        | Display name (`name`), public handle (`preferred_username`) or both             |
| `email`          | Email address (`email`) and verification status (`email_verified`)              |
| `reading_status` | A snapshot of one saved book or edition (`subject_id`, `subject_type`, `state`) |

**Configured scopes** shows everything the client can request. A client registered for all three options
can request `scope=openid profile` when it only needs a display name. Each person can allow or decline
each requested option separately at every sign-in. Handle missing fields even after a successful sign-in.

Read approved fields from `GET /connect/userinfo` for up to five minutes from approval. People can revoke
access earlier at `/sharing`. The ID token omits optional fields. REZICS issues no refresh token.

Below your personal client list, open **Download sign-in and app data** at `/data` and choose
**Developer registrations**. This file excludes organization clients.
Each client’s `claims` array lists its optional scopes in `profile`, `email`, `reading_status` order.
An empty array means sign-in alone. This file excludes personal values shared during sign-in.

### Request one saved reading status

Declare `reading_status` when registering the client. For each authorization request containing that scope,
send exactly one `subject_id` with the lowercase UUID of a book or edition. Omit the parameter for requests
without `reading_status`. The [local reader example](../../examples/connect/README.md#try-a-reading-status-request)
uses `REZICS_BOOK_ID` to select one subject.

The reader can sign in without sharing a status. To preview the saved state, the reader verifies their
identity. Sharing requires a separate choice. After approval, UserInfo may include a `reading_status`
object for up to five minutes. Check its `subject_id` against the requested UUID, accept only `schema:Book`
or `bf:Instance` for `subject_type`, and treat `state` as an opaque value. The snapshot excludes the account
ID, title, notes and progress. It does not follow later changes. The [offline file](#read-one-books-status-offline)
has a separate format and requires a deliberate file selection.

## Publish a client

Until approval, testing is limited to the personal owner or the publishing organization’s current members.
To open sign-in to others, register an HTTPS redirect on a public domain you control. Loopback addresses,
IP addresses and local hostnames are for testing only.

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
Retired clients still count toward the publisher’s limit of 32. Registration grants no access to another account.
Review personal grants in [Security](security.md#security). Manage organization membership on the website.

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
- Organization requests include `organization_id`. Each change sends the signed-in person’s `account_id`
  and the exact `revision` from the reviewed list. Success must return the same person, organization ID and
  handle with a fresh revision. After a conflict, reload and review the current list before acting. Verification
  and reload never repeat a change. Personal requests omit `organization_id` and `revision`.
- A mutation acknowledgement must identify the reviewed account and the matching client in the expected
  state, including the declared scopes, exact links, listing preference and cleared feedback. An ambiguous,
  lost or malformed response leaves an unknown result. Clear the private view, offer a fresh list read and
  keep a generic warning until the same account can inspect the same publisher again. Within that page,
  remember only the operation and previously reviewed account, publisher, app and client IDs in memory.
  Show the comparison next to the matching current client or, for an added client, the matching app.
  A new app has no confirmed ID. Never infer a match from a name, callback or list position. No form data
  belongs in the notice. A refresh or dismissal cannot settle a previous send. A different account or
  publisher, sign-out or denial discards the comparison details. Conflicts require fresh review.
- Page departure clears private display and draft fields and retires pending callbacks. Returning never restores
  an earlier form or confirmation. Changing interface language preserves the active form and sends no request.
- At phone and desktop widths, check that long names and URLs wrap and IDs copy exactly. A keyboard
  user can create a second client under the intended app, cancel retirement or confirm the exact client and
  find the resulting status without losing the surrounding list.
