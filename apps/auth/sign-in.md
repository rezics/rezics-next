# Sign in or confirm a sensitive action

[Auth pages](README.md) · [`signin-page`](src/signin-page.ts) · [`sign-in-transport`](src/sign-in-transport.ts) · [`step-up`](src/step-up.ts) · [`device-verification`](src/device-verification.ts)

Use the [native login contract](../../services/auth/sign-in.md) to distinguish an authenticated session from permission to run a command. A device request has its own [issuer review](../../services/auth/device-authorization.md).

## Sign-in

The [sign-in transport](src/sign-in-transport.ts) accepts only the exact six-field native
SessionProof for the submitted fixed profile and verified authentication methods. This covers
ordinary login, account-operation step-up, management and rename review, automated-account creation, operator
transfer and organization membership reauthentication. Each HTTP call has one five-second lifetime through fetch
and streamed bounded body completion, including abort-ignoring transports; it preserves same-origin cookies,
no-store and redirect rejection and performs no retry or extra read. Password, passkey and authenticator
attempts receive 429 `authentication_denied` with the native retry delay. Only factor completion recognizes
401 `invalid_authenticator_code`. A native suspension response is a known
refusal and uses existing credential-denied copy. Lost, malformed or excess replies remain unavailable.

HTTP 202 requires a further action. A `second_factor_required` reply carries a 43-character
challenge ID. Send it with the selected method and code to `POST /signin/authenticator`.
The [proof parser](../../packages/auth-contract/src/sign-in-response-bounds.ts) requires the
original `pwd` or `pop` followed by `otp` and `mfa`. A passkey reply can instead require an
[installation proof](src/device-sign-in.tsx). Verify that the final account matches the challenge.
Neither intermediate response alone establishes a signed-in account.

A primary password attempt makes one `/signin` POST. Passkey authentication makes one options POST and one
assertion POST. The validated discoverable options response is shared for four minutes across conditional mediation
and an explicit prompt; failed entries are evicted by identity, and dispatching the assertion consumes the challenge.
Account-operation reauthentication only confirms the existing human/profile and then follows its original review or
return; it never approves or executes the protected command. Mounted return history remains generic and keeps the
first unresolved attempt across later reads or authentication.

The sign-in page first reads `POST /signin/page` with only its current route query; the entered email is never sent to
this read. Auth returns the installed password and passkey methods, the current viewer from the existing native session
authority, and a bounded same-origin continuation. A signed-in visitor sees the account's own email as a private label
and can continue or open the existing sign-in form to switch accounts. A `prompt=login` continuation requires an
interactive sign-in. The projection is advice only; `/authorize` and `/signin` still evaluate the current native
session and request when used.

## Sign-in providers

Ordinary login reads enabled providers from the `X-Rezics-Social-Providers` header on the existing
`/signin/page` response. The provider choice is separate from account-operation and step-up authentication.
Selecting a provider retires idle autofill and starts one `POST /signin/social/start`. The browser generates a
fresh 32-byte base64url flow, stores the flow, purpose, provider and bounded login query in the initiating tab,
and navigates to the selected provider's HTTPS origin. A link also names the reviewed account. Local continuation
records expire after 15 minutes. No password, provider token or returned email goes into browser storage.

Only the exact return marker for that tab and purpose may consume the flow for one `POST /signin/social/finish`.
A login requires a native `login` proof with empty scope and the `federated` method, including the usual
authenticator challenge when required. Lost acknowledgements use the session check. The original query goes
through `signInTarget` and the callback marker never becomes an authorization parameter.

An unlinked provider may suggest its verified email on the mounted login form. The visitor must still authenticate
an existing account or choose Standard signup. Only that explicit choice starts the password form. Ordinary signup
continues to default to Enhanced. After native sign-in the visitor reviews the provider on Security, where linking
requires a new authorization. They can resume the original request whether they link or skip it.


## Select a saved account or add one

Continue belongs to the active identity. Show the chooser's optional display name with the admitted
email, falling back to @handle for an account without email. Without a display name, lead with @handle
or the native email. Suppress duplicate lines. Keep long domains together when they fit. Without either
address or handle, provide a distinguishable short ID with inspection and copying outside the action.
Use the same identity in the list, current account and sign-out review. No profile or image requests
leave the browser to populate these rows. Labels never select a session.

Selecting a saved account returns focus to the identity read back from Auth. Warn if a different
account comes back, even if it was the one active before selection. **Manage** switches the other
rows to sign-out controls until **Done**. Confirm the saved identity before ending its session.
The session check lives there or appears directly without other accounts. Failed list reads offer a
fresh review. **Add another account** shows the affected identity and the effects of replacing or
retaining it when the browser chooser is available. A full or unreadable list cannot offer retention.
With no active account, show saved choices first on entry and credentials first after explicit addition.

Confirming **Add another account** retains the current login on a trusted browser and starts an empty sign-in
form. Up to four retained accounts can appear alongside the active account. Selecting one always
returns to review. Signing out a saved account revokes its original session. Continue rechecks the
displayed account and destination before leaving the chooser. Vault's explicit account switch
opens this chooser, while forced authentication and third-party prompts keep their credential checks.
Security → Sessions offers **Sign out everywhere** after a fresh review. This ends the reviewed
account's active sessions and hosted Vault access. Other accounts and offline copies survive.

The page read, Website recovery link and same-tab provider return accept the original query up to
[8,192 UTF-8 bytes](../../packages/auth-contract/src/sign-in-response-bounds.ts), including the full Website scope list
and issuer metadata. The serialized request and response each have a 16 KiB limit. One exact user-key identity read
supplies at most one viewer. The response also contains two fixed method flags and one same-origin continuation
of at most 12 KiB after URL encoding. It sends no credential inventory or entered email. Auth/Access failure offers
Retry, never inferred sign-out or an empty method list.

When credentials are available, place recovery by the password field and the session check after the sign-in
methods. When authentication is uncertain, put the session check directly under the warning. Keep the recovery
completion notice above the new sign-in choice. Sign-up shows one set of labelled fields, one security check
and one submit action. The sign-in form has labelled email and password fields with password-manager autocomplete. [`src/sign-in.ts`](src/sign-in.ts) holds the
provisional client id (`login`) and scope (`[]`). It uses the shared [`src/api.ts`](src/api.ts) client to send JSON to same-origin
`/signin` with same-origin credentials. The browser supplies the issuer `Origin`; redirects fail closed, and network
failures become an unavailable result. Browser-unsupported passkeys, a missing native passkey method and an actual
native credential refusal have separate localized messages.

During an explicit sign-in, disable account switching and session review; switching before dispatch retires
conditional mediation and the old Continue control synchronously. Native email is display context, never credential input.

The current account, credential entry for another account, pending authentication, unavailable advice and reviewed session
are distinct mounted choices. Continue belongs to that choice, not merely the last loaded page. An explicit passkey operation owns the method controls until its response retires; a password cannot replace it. Same-turn events share LoginAttempt's exclusion before React renders. A dispatched request cannot be
cancelled at the server by changing browser presentation. Account-operation returns use the existing step-up selectors and
confirmation helpers; a page review cannot complete or replay them.

## Check an uncertain sign-in

When authentication has no confirmed response, the page clears the password, removes the old account label and offers
**Check who’s signed in**. The email remains only in mounted component state until review. This makes exactly one bounded
`POST /signin/page` read with the original query. It does not resend authentication. The review explains a changed
account, signed-out state or unavailable observation before another explicit choice. Even a matching account is not
evidence that the uncertain request succeeded. The person may deliberately continue a supported current-session return
or choose credentials again; neither step claims the uncertain request failed or was cancelled. Review clears
credentials, invalidates conditional mediation and never automatically starts another ceremony. No private choice or
credential data survives pagehide; BFCache restoration starts with one fresh native observation.

Sign-in follows the [mounted operation lifetime](page-lifetime.md#mounted-operation-lifetime) and retains only the generic method and phase.
An active request has one warning. After departure, retain unresolved sign-in or saved-account changes
in history without names or identifiers. An interrupted saved-account change requires a fresh observation.
Retire saved rows with their viewer even if Continue observes a different viewer directly. Idle autofill alone does not
warn on departure; possibly sent autofill does. Switch retires previous autofill, Continue and completions
synchronously. Button and autofill passkeys remain separate browser choices even when they share cached options.
A deliberate new authentication needs current advice; retained return never starts autofill. Existing exact
step-up helpers retain their native preflight/readback and conservative possible-dispatch classification.

The whole-call bound remains one bounded native page read per entry, retained return or deliberate read Retry,
one password authentication or two primary passkey Auth calls (options plus response, with the existing four-minute options
cache), and the existing native preflight/readback for operation confirmation. Local phase observation, dismissal,
focus and return history add zero I/O, inventory scans, polling or speculative commands.

## Continue after sign-in

After successful sign-in, the browser navigates to `/authorize` with the received query, preserving repeated and empty
parameters and removing every `sig`, `exp`, `prompt` and `return_to`. It keeps `max_age`. Without a remaining query it
navigates to `/security`, or to the `return_to` path when it is on the fixed list of Auth page paths (now only
`/security`, `/account/delete` and `/organizations/new`, plus `/consent` with exactly one nonempty `client_id` and one `scope`);
it is never forwarded to `/authorize` and never an absolute URL or another origin. Form success still uses this client
validation and the native handler does not return a navigation target. The page-read continuation is a separate
same-origin hint for an already signed-in visitor; the native authorization route checks the session again on use.
Sign-up preserves the login query. Return to REZICS sends a denial only to the configured
[Website callback](../web/src/session/README.md#website-sign-in).

## Passkeys and password entry

Where the browser has WebAuthn, login offers the passkey first. [`src/passkeys.ts`](src/passkeys.ts) starts the primary prompt using
`@simplewebauthn/browser` and the shared bounded sign-in receiver. A "Sign in with a passkey" button asks `POST /signin/passkey/options`
with `{}` for discoverable-credential options, prompts, and sends `{ response, client_id: "login", scope: [] }` to
`POST /signin/passkey`, which can require [device approval](security.md#account-protection). Success resumes with `signInTarget`. Where the browser supports
conditional mediation, the email field carries `autocomplete="username webauthn"` and the same ceremony runs in the
background so the browser can offer passkeys in autofill. Both start from one set of options, which the page shares for
four minutes, so the primary ceremony takes two Auth calls. A dismissed explicit prompt (`NotAllowedError`) gives an attached next step; replacing idle conditional mediation is silent. A definitive refusal shows a passkey-specific alert; an unconfirmed outcome offers
current-session review. Without WebAuthn the page shows no passkey control and the email field keeps
`autocomplete="username"`.

Password, explicit passkey and autofill completions belong only to the current login journey. Changing the
URL, leaving the page or restoring a cached document discards old callbacks and private inputs. A password
submission can replace conditional mediation only before its assertion dispatch; only a current completion may unlock the form or navigate.
Replacement cancels the browser ceremony, without undoing a server sign-in or retrying an uncertain request.

Login Stay/Leave protects non-whitespace email, any password or a pending explicit sign-in in memory; Stay retains validation, the current request and focus, Leave clears inputs and retires callbacks, reload/close uses the browser warning, and replacement login requests or successful validated returns bypass the choice. Background conditional passkey autofill alone does not warn.

The submit button stays enabled until a request is pending. Submission validates the email and password, marks each
invalid field with a linked error, and focuses the first invalid field. The password uses the shared in-field show and
hide control. A refusal keeps the email, clears the password and focuses a destructive alert with an icon and title:
401 reports incorrect email or password without identifying an account, 429 includes valid `Retry-After` seconds,
and an unconfirmed response enters current-session review without a resend or a success claim.

## Step-up

A signed-in browser whose session is not fresh enough for `prompt=login` or `max_age` arrives at
`/step-up` with the authorization query, `sig` and `exp`. One sentence explains why confirmation is
needed. The form asks for email (`autocomplete="username"`) and password
(`autocomplete="current-password"`).

Keep the private signed-in identity beside the choice to use its email. Selecting the address fills
only the email field and focuses the password. Choosing another account clears both fields, restores
password masking and focuses email. Explain that signing in with a different account replaces the
session and may require restarting the request. Neither choice signs in or changes the pending action.
If the current account read fails, withhold credential entry and offer Retry or Security.

Departure is protected when the email has non-whitespace text, the password is nonempty, or a confirmation is pending; leaving clears local input and retires callbacks while any dispatched sign-in continues.

`src/step-up.ts` reuses `signIn` and `signInTarget`. Confirmation is one browser `POST /signin` with
the same `client_id` and `scope` as sign-in. On success, Auth replaces the previous session. The
browser then resumes at `/authorize` with that query, removing every `sig`, `exp` and `prompt` and
keeping `max_age`. With no authorization query left, it goes to the `return_to` path when it is on the fixed list of Auth
page paths (now only `/security`), and to `/security` otherwise. `return_to` is never forwarded to `/authorize`, and
an absolute URL or another origin is never followed. The response body never supplies a navigation target. Security
settings send a person to `/step-up?return_to=%2Fsecurity`, so password and passkey confirmation both return there.

When the method is available and the browser has WebAuthn, a "Verify with a passkey" button precedes password entry. It asks
`POST /signin/passkey/options` for options, prompts, and sends `POST /signin/passkey` with the same `client_id` and
`scope`; success resumes as above. A dismissed prompt is silent and other failures use the same alert. Without WebAuthn
the button is absent. Explain unavailable methods without assuming everyone has a password. Keep
account recovery within reach of the credential form. Staying after a departure prompt returns
focus to the initiating link when it is still present.

A wrong password, rate limit or outage uses a destructive alert with an icon and title for 401, 429 and 503 and keeps
the person on the page. Submission validates email and password, links field errors to their inputs and focuses the
first invalid field. Password visibility uses the shared in-field control. The submit button stays enabled until a
request is pending and shows its loading state while waiting.

Each confirmation belongs to the current page and exact request URL; departure, a changed request or cached-document
restoration retires its callbacks and clears private inputs. Password submission may replace a passkey prompt,
cancelling the browser ceremony without undoing a dispatched server sign-in or automatically replaying it.

The server render has no browser location. The mounted form captures the exact request query and origin once after
hydration, and return review waits for that capture. Server markup contains no location-derived value, so the server
and first client markup agree. A server render that reads `window` switches its boundary to client rendering, so
[`step-up-server-render.test.ts`](tests/step-up-server-render.test.ts) renders each page in a realm without `window` and rejects that marker.
Hydration is checked through the real Start client: [`start-client-handoff.test.ts`](tests/start-client-handoff.test.ts) mounts the captured dev-server
documents for login, Security and step-up, and each must hydrate without recoverable errors.

Step-up rereads the exact retained account or organization operation after authentication and again after native session observation. A replaced, missing or malformed continuation refuses the old return, preserves replacement storage and asks the person to review the action again; authentication does not execute it.

The management return consumes the full bounded human proof without reducing it to account-session advice. Only the
exact management client, complete ordered profile, selected actor and fresh human method qualify. The original
operation snapshot and `returned` continuation phase remain required through deliberate confirmation and native
approval; a matching observation cannot replace those checks or create approval by itself.

Stored account, management and rename-review envelopes are limited to 65,536, 262,144 and 256 UTF-16 code units (`String.length`), respectively. The account allowance covers both 4,096-code-unit account ID fields at six JSON output code units per input unit plus fixed envelope fields; the management allowance covers the largest closed descriptor with eight 4,096-code-unit strings, worst-case JSON escaping and fixed fields; the UUID-only review envelope fits within 256. The initiating account ID uses the existing 4,096-code-unit native descriptor text ceiling without adding an identifier format rule. Each reader checks the retained string length before `JSON.parse`; malformed or oversized values remain untouched and refuse the old return before session observation or an operation. Account envelopes retain compatibility with a missing optional `submitted` marker and reject unknown outer fields. Writers serialize only closed canonical fields. Account storage access errors remain absent; management and rename-review storage access errors remain invalid.

When a cached step-up page returns, its secret-bearing form and credential ceremony retire. The mounted page keeps only a generic unsent, refused, acknowledged or unresolved classification; it uses no browser storage. It reads current step-up advice before offering a deliberate continuation or a separate fresh confirmation. A current actor is an observation, not proof that an earlier request caused it. Review never authenticates, executes the account action or navigates automatically. A replaced or unavailable continuation remains unresolved and can be left without implying cancellation.

See [Recovery](registration.md#recovery) for shared advice and bounds.

## Approve a device

Device verification uses the ordinary sign-in and account chooser with a fixed return to `/device`. The person
enters the code from the device after signing in. The page submits the code in a same-origin POST and displays
the issuer's account, registered application and exact permissions before offering explicit approval or decline.
The issuer's client ID selects the scope set. REZICS Library shows its renewal terms for named devices and the
five-minute limit for its unnamed command. The review handle stays in mounted memory. Account switching requires
code entry again. A lost decision reply directs the person to check the initiating device.

For a named Library device, review these optional permissions separately.

- `launcher:observe` lets the device send game diagnostics for your account. Library also needs
  [Game diagnostics](../library/packages.md#optional-game-diagnostics) enabled for that account on that
  device. Review the data sent to REZICS and the limit on [studio totals](../../services/kernel/src/launcher/README.md#build-insights).
- `launcher:report` lets the device report a specific extension release and a private reason to moderators.
  This permission alone cannot send game diagnostics.

Approval covers all listed permissions. Decline a broader request and ask the device for fewer permissions.
You can also [remove access later](security.md#review-sessions-and-devices).

[REZICS Personal Agent](../../examples/agents/personal.md) requires a host name. The host supplies that label
and may pass private results to a model. Compare the name, account and permissions with the command you started.
Each fresh review starts at **One request**. It expires in five minutes and the first admitted operation consumes
it even on failure. Discovery and connection status checks do not consume it. For a task that needs several
requests, choose **8 hours** or **24 hours**. **Up to 90 days** requires renewal within each 30-day idle period.
The browser sends the selected duration only with approval. If any duration is unknown or missing, start a new
review. Decline a broader request and run the command again with fewer permissions.

Keep consequences beside the exact permission, including in the compact list in Security. For
[private labels](../../docs/capabilities/library/labels.md), distinguish undoing a removal on one entry
from restoring a whole label. For [personal questions](../../docs/capabilities/catalogue/scores.md#scores-on-pages),
show which answers the host can read and which it can change. Compare the personal agent request
with a Library device requesting `rating:vote`. A vote on a shared question can count toward the
average even when its visibility is private.

After approval, return to the host to complete the connection. The same page links to
[Devices and sessions](security.md#review-sessions-and-devices) to check or end access.
