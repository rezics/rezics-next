# Register a client and use Sign in with REZICS

[Auth service](README.md) · [`developer-apps`](src/developer-apps.ts) · [`connect`](src/connect.ts) · [`connect-claims`](src/connect-claims.ts)

Use Connect for an external sign-in. The application can request selected profile or reading data. Each disclosure needs the current grant, a live source session and an eligible registration.

## Developer clients and Sign in with REZICS

[Product behavior](../../docs/capabilities/accounts/clients.md#sign-in-with-rezics) · [Console](../../apps/auth/developers.md) ·
[Reader example](../../examples/connect/README.md)

The Connect issuer is the configured Auth origin followed by `/connect`. Discover it at
`/connect/.well-known/openid-configuration`. The website issuer, its confidential client, the native
Device flow and Kernel API audience are separate. Connect shares the existing signing lifecycle and public
`/.well-known/jwks.json`. Use [OpenID Connect code flow](https://openid.net/specs/openid-connect-core-1_0.html#CodeFlowAuth)
and [OAuth security practice](https://www.rfc-editor.org/rfc/rfc9700.html) with the following supported profile.

## Register and submit an application

- A human signed in interactively through a first-party client uses the same-origin JSON
  `POST /developer/apps`. Send `{action:"list"}`, or bind a mutation to the returned `account_id`.
  Creation takes `action:"create"`, `name`, `platform`, `redirect_uri` and optionally the owner's existing
  `app_id`. Declare a fixed `claims` array at creation, defaulting to empty. Each of `profile`, `email` and `reading_status`
  may appear once. Auth stores them in that order and compares them in operator review. The underlying
  consent and client API scope sets stay limited to `openid`. Submission, unlisting and retirement take `action:"submit"`, `action:"unlist"` or
  `action:"retire"` and `client_id`. Submit also takes `publication:{homepage,privacy,support,listed}`.
  All three URLs must be public HTTPS URLs on the callback origin, each at most 256 characters, with no
  credentials, query or fragment. An IP address or local development host cannot be a publisher origin.
  Each submission gets a new private UUID, including a re-submission of identical data after rejection.
  Each successful response contains the current account and its bounded `apps` list. Serialize changes on
  the owner and the selected client. A lost response requires a fresh list before another decision.
- Open `/developers?organization_id=<uuid>` for a team. Include `organization_id` on every team request.
  Auth requires the management client, exactly `account:manage` and an interactive human authenticated
  within ten minutes. A missing or stale management session requires step-up. Access checks the direct
  owner's current role, reservation and management permission on that organization. The response keeps
  the human `account_id` and adds `organization:{organization_id,handle}` and an opaque `revision`.
  Send the human ID and revision with every change. Under the owner lock Auth compares the human, label
  and ordered client versions. Each client transition rotates its private organization revision UUID,
  including operator decisions and resubmissions. On conflict reload the list and review again.
  Recheck session, owner, label and permission before commit and before releasing the inventory.
- Team clients use the organization's own native erasure anchor. Its first registration creates an
  empty Auth user row without email or credentials. No creator identifier is copied to the registration.
  Removing a human leaves the team inventory intact. Organization erasure drains its clients and their
  dependent records. Personal exports and client inventories always select the signed-in human.
- Before publication, a trusted operator checks the publisher, application name, control of the complete
  callback origin and path, privacy notice and support contact. Reject misleading branding, borrowed
  domains, endpoints that forward arbitrary destinations or callbacks containing personal data.
  `service.internal.developerReviewQueue(after?)` pages 20 submitted clients with a one-row lookahead.
  Use the [operator command](review-apps.md) or pass the exact reviewed result including publication,
  `owner_kind` and submission ID to `service.internal.reviewDeveloperApp({...row, decision:'publish'})`. Rejection returns a
  client to testing. Suspension retires a published client permanently. Both require a fixed feedback category
  and clear listing consent. Resubmission, retirement or a listing change invalidates earlier snapshots.
  Public requests cannot approve clients or write operator feedback.

## Publish a directory listing

- Public `GET /connect/apps` takes either the optional UUID cursor `after` or one to four distinct
  `app_id` values. The latter selects only those UUIDv4 keys through the same listing predicate and
  publisher admission. Return the eligible subset in input order with `next:null`. Omit unavailable IDs
  without distinguishing missing, suspended, unlisted and withdrawn apps. Reject mixed and duplicate
  parameters. The partial directory index orders opted-in
  published clients by app and client. Read the first eligible client per app in UUID order with one extra app
  for lookahead. Bound each page to 20 apps, recheck each distinct publisher through Access and skip inactive
  owners. The cursor follows the last scanned app, so even an empty page may allow continuation. Return only
  the app ID, name, representative platform, the three reviewed links and `organization`. The directory and
  sign-in review use the same public organization ID and handle, or null for personal apps. Testing and
  submitted clients require the personal owner or current organization membership at review, approval,
  exchange and UserInfo. The review binds the exact publisher label. Directory reads need no viewer session.
  Withdrawing a listing leaves authorization intact. A sibling can still represent the app.

## Request a code and preview shared data

- Start `GET /connect/authorize` with `client_id`, the exact registered `redirect_uri`, `scope=openid`,
  `response_type=code`, fresh random base64url `state` and `nonce` (22–128 characters each),
  `code_challenge_method=S256` and the base64url SHA-256 challenge. Auth Pages owns this document.
  Add declared optional scopes to `openid` as space-separated names. Duplicates or undeclared scopes fail
  without redirect. Browser review and decision POSTs require the issuer origin, cookie and JSON. Review binds the exact
  account, session, epoch, request, application status, approved links, consent revision and preview for
  five minutes. `POST /connect/review` returns a `claims` object keyed only by requested optional scopes.
  A null entry is unavailable. Profile uses a current, active, unfenced human's display name and handle via
  the trusted Access port. Hosts without this port omit profile data. Email and its verification flag come
  from the native user. Send the chosen subset as `claims` on `POST /connect/decision`, defaulting to
  empty. Decline accepts only the empty set. A review requesting optional data also binds the previous
  sharing revision. The browser
  verifies the callback against that review. Decline returns `error=access_denied`. Both returns bind
  the original state and issuer. Invalid requests have no external return.
- Request `reading_status` with one additional `subject_id`, a canonical lowercase book or edition UUID.
  Reject a missing, duplicate or unrelated selector. The review adds `reading:{subject_id,step_up}`.
  Its `claims.reading_status` stays null until the first-party preview can display the exact Subject ID,
  type, title and state. A ten-minute interactive preview session uses `rezics-auth-reading-preview` with
  exactly `library_entry:read` and `subject:read`. This profile cannot issue a browser API token at `/token`.
  A host that supplies `readConnectReadingPreview` registers the profile and advertises the optional scope.
  The [native binding](../kernel/src/access/connect-reading.ts) runs one mounted Library point read under
  the live human proof before taking the consent writer. Its exact result participates in the review
  binding, so a changed state or title between preview and approval requires a new review. The reader can
  sign in with the status left unchecked even when no entry is available.

## Exchange the code and read UserInfo

- Exchange the code within 60 seconds via form POST to `/connect/token` with `client_id`, `code`,
  `redirect_uri`, `grant_type=authorization_code` and `code_verifier`. Verify the signed ES256 ID token,
  issuer, audience, expiration and nonce. The access token works only for `GET /connect/userinfo`
  with a Bearer header. Check its subject against the ID token. Both lifetimes are five minutes. There is
  no refresh token. The Auth secret derives isolated keys for review, opaque codes and UserInfo envelopes.
  Each native user has an independent random `connect_subject_seed`. It keys the issuer and app ID for
  a stable pairwise subject across platforms, reconnects and signing or envelope key rotations. Keep
  this private field with the native user through restoration. Erasing the user erases the seed.
- The token response reports only granted scopes. Optional fields appear exclusively in UserInfo.
  Match its `sub` before using `name`, `preferred_username`, `email` or `email_verified`. Never join accounts
  on these fields. Optional access expires five minutes from approval, even if token exchange occurred
  later. The encrypted code and access token bind the approval and keyed digests of the reviewed values.
  For an approved book they additionally carry the fixed `reading_status:{subject_id,subject_type,state}`
  statement. UserInfo can return only that snapshot. It neither reads the Library again nor returns the
  title, revision, progress, history or notes. A changed selection or identity value prevents exchange
  of a code that depends on it. Each UserInfo read omits changed identity fields and any field whose
  approval expired, was replaced or was revoked. Other retained fields remain available. A new decision on optional scopes replaces the previous selection for this client.
  A plain `openid` request neither uses nor renews it.

## Review or withdraw sharing

- Interactive, same-origin JSON `POST /connect/sharing` takes `{action:"list",after?:client_id,viewer?}` and returns
  up to 20 unexpired approvals in client ID order, with only their client IDs, labels, scope names,
  deadlines and revisions. The page also includes its account and an opaque `viewer` tag. Use `next` for another page. The consent index bounds the time range.
  `{action:"check",account_id,client_id,viewer?}` checks the selected account against the interactive viewer and
  uses the same approval criteria with exact client equality, independent of page position. It returns
  `{account_id,client_id,grant,viewer}` with one approval or an explicit null. Both reads reject a mismatched
  [viewer tag](private-reads.md#recent-security-activity) before any grant lookup and recheck the session before reply.
  `{action:"revoke",account_id,client_id,revision,retain}` accepts only a strict subset of the displayed
  selection, including `[]`. Under the issuance and consent locks it rotates the sharing revision, preserves
  the original deadline for any remaining fields and leaves sign-in intact. The client checks the current
  page once with its viewer tag after confirmation, a stale review or a lost response. The list describes approvals even if source sessions ended early.
- Only the newest code for a user and client is outstanding. Its digest lives on the exact native consent
  row and is consumed once under the issuance and consent locks. The encrypted envelope carries the
  reviewed session and revision. Neither consent nor the code grants a Kernel action. Security sends the
  existing empty replacement to disconnect. The native consent writer changes revision and clears the
  code digest without changing other login sessions. Every UserInfo read and exchange requires the same
  revision, live source session, active human, eligible publisher and admitted client. A separate site's local session can
  outlive the connection. Never log codes, callback queries, cookies, tokens or decision bodies.

Registration and ownership use the existing Auth client, coverage, user and native erasure lifecycle.
The console returns at most 32 clients per owner, including retired clients. The shared contract bounds
names, callbacks and platform names. Protocol reads use fixed client, consent, user and session keys.
Browser reads use one request per review, plus one per deliberate action. Transport budgets use the same
trusted peer and global counters as device enrollment. A retry never bypasses the current session check.
