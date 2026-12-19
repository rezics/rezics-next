# Developer console

On [Account](README.md#account-home), open **Developer console** or visit `/developers`. Sign-in returns to that
fixed page without an app selector. The current account owns the registrations shown. The technical account ID
lets a developer check the owner before creating an app. The [sign-in guide](src/developer-guide.tsx) at
`/developers#guide` stays available while signed out.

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

Only the owner can test a new client. For HTTPS clients, **Submit for review** asks REZICS to review that
client. Other people can sign in after operator approval. **Retire client** requires explicit confirmation and
permanently stops new sign-ins. The console shows retired clients because they still count toward the account limit
of 32. Client registration grants no access to another account. Review personal grants in
[Security](README.md#security). Team management and key management are outside this console.

## Returning to a sign-in review

A fresh review shows the registered callback and the account that would sign in. Switching accounts restarts
review. Returning from the browser cache while a decision is in flight never resubmits it. If an approval was
sent and its response is missing, visit Security to review current connections. Restart the sign-in at the
requesting service when needed.

## Interaction and disclosure

- One same-origin JSON `POST /developer/apps` with `action: "list"` loads the account and clients on mount,
  persisted page return or explicit refresh. Each deliberate creation, submission or retirement sends a single
  POST bound to that account. Its response includes the updated list. The browser waits at most five seconds
  through the bounded 64 KiB reply, with no polling, automatic resubmission or per-client reads.
- A mutation acknowledgement must identify the reviewed account and the matching client in the expected
  state. An ambiguous, lost or malformed response leaves an unknown result. Clear the private view, offer a
  fresh list read and keep a generic warning separate from current state. A refresh cannot settle a previous
  send. Signing out, access loss and conflicting updates require fresh review.
- Page departure clears private display and draft fields and retires pending callbacks. Returning never restores
  an earlier form or confirmation. Changing interface language preserves the active form and sends no request.
- At phone and desktop widths, check that long names, IDs and redirect URIs wrap and are selectable. A keyboard
  user can create a second client under the intended app, cancel retirement or confirm the exact client and
  find the resulting status without losing the surrounding list.
