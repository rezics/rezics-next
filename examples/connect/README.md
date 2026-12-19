# REZICS reader examples

## Preview a reading status offline

Open [reading-status.html](reading-status.html) in a browser, or download the localized HTML example from
`/developers#reading-status` in Auth. The file contains the whole example. It works offline without a server,
dependencies, sign-in or app registration.

1. In REZICS, open the Library controls for a saved book or edition. Choose
   [Export this book’s reading status](../../apps/web/src/library/README.md#export-one-books-reading-status).
   Review the contents and choose **Download JSON**.
2. In the local HTML page, choose **Choose JSON file** and select `rezics-reading-status.json`.
   Check the title, exact subject, recorded state and the language of the state label.
3. Choose **Clear preview** when finished. Closing the page also clears the preview. The file remains
   on the device until its owner deletes it.

The example reads only a file the person selects. It renders text locally without uploading, logging or
storing the record. File contents are editable. Treat them as a personal statement about this one subject.
Never use them to identify a reader, link accounts, grant access, prove reading history or infer the
status of another book or edition. The `state` value is opaque. Display `state_label` in its given language
without assigning a new meaning to it.

### File format

Version 1 is a single UTF-8 JSON object of at most 16,384 bytes. Each field below occurs exactly once.
Reject additional fields. Lengths are in UTF-16 code units. Text must be nonblank and exclude Unicode
controls (`Cc`), bidirectional controls (`Bidi_Control`), line separators (`Zl`) and paragraph separators (`Zp`).

| Field          | Value                                                                |
| -------------- | -------------------------------------------------------------------- |
| `format`       | `rezics-reading-status`                                              |
| `version`      | Number `1`                                                           |
| `subject_id`   | Lowercase hyphenated UUID                                            |
| `subject_type` | `schema:Book` or `bf:Instance`                                       |
| `title`        | Text, 1–1024                                                         |
| `state`        | Text, 1–128                                                          |
| `state_label`  | Text, 1–256                                                          |
| `language`     | Up to 64 characters matching `^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$` |

## Sign in to a local reader with REZICS

Use an Auth deployment that includes [Developer console](../../apps/auth/developers.md) and Connect.
This standalone Bun server demonstrates a public client using OpenID Connect discovery, authorization code
with S256 PKCE, signed ID token verification and a UserInfo subject check. No account API token is issued.

1. Sign in to Auth and visit `/developers`. Create **Reader**, select **Web**, and register
   `http://127.0.0.1:4317/return`. Copy its client ID. Test as the personal owner or a current member
   of the publishing organization.
2. From this directory run the commands below. Set `REZICS_ISSUER` to the exact Auth origin followed by
   `/connect` for a development deployment. The default is `https://auth.rezics.com/connect`.
3. Open the printed address, choose **Continue with REZICS**, check the destination and approve.
   Repeat and decline to see the alternate return. In Auth, open **Security** and remove the Reader connection.
   A new visit asks for permission again.

```sh
bun install
REZICS_CLIENT_ID='app-…' bun server.ts
```

To try optional data, create a separate test client with the profile and email options selected.
Set `REZICS_SCOPE='openid profile email'` alongside its client ID. Approve only the profile and confirm
the callback shows only the profile category. Repeat with neither selected. Both choices allow sign-in.
The example checks the UserInfo subject and prints only category names. No optional data is required
or stored. In Auth, visit `/sharing` to review or narrow a five-minute approval.

The callback requires the same browser and expires after five minutes. Only the latest attempt in that browser
can complete. This local demo binds to IPv4 loopback, holds attempts in memory and creates no persistent user
records. For deployment, use a separate reviewed HTTPS callback, secure cookies and a shared one-use attempt
store. Exclude callback URLs, cookies, codes and token bodies from logs. Treat the verified issuer and subject
together as the account key. Disconnecting REZICS cannot delete a separate service's existing records.
